import { planReadingRoute } from '../../features/world/application/semantics/PlanReadingRoute.js';
import type { WorldSemantics } from '../../features/world/application/semantics/WorldSemantics.js';
import type { NoteLink } from '../../features/world/domain/NoteAtlas.js';
import type { WorldPoint } from '../../features/world/domain/SpatialPrimitives.js';
import { required } from '../elements.js';
import {
  drawReadingRoute,
  readingRoutePlaces,
  stationRole,
  type ReadingRoutePlace,
} from './MapReadingRouteDrawing.js';

interface ReadingRouteOptions {
  readLinks(
    notebooks: readonly string[],
    pages: readonly string[],
    signal: AbortSignal,
  ): Promise<NoteLink[]>;
  fitRoute(points: readonly WorldPoint[]): void;
  openNote(pageId: string): boolean;
  onToggle(): void;
}

/** Keeps the link lookup and its drawing scoped to the current live map. */
export class MapReadingRoute {
  private readonly toggle: HTMLButtonElement;
  private readonly selector: HTMLSelectElement;
  private readonly result: HTMLElement;
  private readonly status: HTMLElement;
  private readonly list: HTMLOListElement;
  private svg?: SVGSVGElement;
  private layer?: SVGGElement;
  private places = new Map<string, ReadingRoutePlace>();
  private notebooks: readonly string[] = [];
  private controller?: AbortController;
  private invitation?: { id: string; accept: () => void };
  /** Previewing a path is not a visit. Accept only on a successful open of its source. */
  follow(pageId: string, accept: () => void) {
    if (!this.svg || !this.places.has(pageId)) return false;
    this.setActive(true);
    this.options.onToggle();
    this.selector.value = pageId;
    this.selector.focus();
    void this.plan(pageId, { id: pageId, accept });
    return true;
  }
  opened(pageId: string) {
    if (!this.invitation || this.invitation.id !== pageId) return;
    const { accept } = this.invitation;
    this.invitation = undefined;
    accept();
  }

  constructor(
    private readonly panel: HTMLElement,
    private readonly options: ReadingRouteOptions,
  ) {
    this.toggle = required(panel, '[data-reading-route]') as HTMLButtonElement;
    this.selector = required(panel, '.map-reading-route-start') as HTMLSelectElement;
    this.result = required(panel, '.map-reading-route-result');
    this.status = required(this.result, '.map-reading-route-status');
    this.list = required(this.result, 'ol');
    required(panel, '[data-exit-route]').onclick = () => {
      this.setActive(false);
      this.options.onToggle();
      required(panel, '.map-actions summary').focus();
    };
    this.toggle.onclick = () => {
      const active = !this.active;
      this.setActive(active);
      this.options.onToggle();
      if (active) this.selector.focus({ preventScroll: true });
    };
    this.selector.onchange = () => void this.plan(this.selector.value);
  }

  get active(): boolean {
    return !this.selector.hidden;
  }

  setDrawing(semantics?: WorldSemantics, regionId?: string): void {
    this.clear();
    const svg = this.panel.querySelector<SVGSVGElement>('.map-canvas > svg');
    if (!semantics || !svg) return;
    const regionPages = regionId
      ? new Set(
          semantics.settlements
            .filter((place) => place.regionId === regionId)
            .map(({ pageId }) => pageId),
        )
      : undefined;
    const places = readingRoutePlaces(svg, regionPages);
    if (places.length < 2) return;
    this.svg = svg;
    this.notebooks = regionId ? [regionId] : semantics.regions.map(({ id }) => id);
    this.places = new Map(places.map((place) => [place.pageId, place]));
    this.selector.replaceChildren(
      new Option('选择起点…', ''),
      ...places.map(({ title, pageId }) => new Option(title, pageId)),
    );
    this.toggle.hidden = false;
  }

  clear(): void {
    this.setActive(false);
    this.toggle.hidden = true;
    this.selector.replaceChildren();
    this.svg = undefined;
    this.places.clear();
    this.notebooks = [];
  }

  private setActive(active: boolean): void {
    this.toggle.setAttribute('aria-expanded', String(active));
    required(this.panel, '[data-exit-route]').hidden = !active;
    this.toggle.hidden = active || !this.svg;
    if (active) (required(this.panel, '.map-actions') as HTMLDetailsElement).open = false;
    this.selector.hidden = !active;
    this.result.hidden = !active;
    this.selector.value = '';
    this.clearRoute();
    if (active) this.status.textContent = '选择一个聚落，沿笔记引用继续阅读。';
  }

  private clearRoute(): void {
    this.invitation = undefined;
    this.controller?.abort();
    this.controller = undefined;
    this.layer?.remove();
    this.layer = undefined;
    this.list.replaceChildren();
    this.status.textContent = '';
  }

  private async plan(
    pageId: string,
    invitation?: { id: string; accept: () => void },
  ): Promise<void> {
    this.clearRoute();
    const svg = this.svg;
    if (!this.active || !svg || !this.places.has(pageId)) {
      this.status.textContent = '请选择路线起点。';
      return;
    }
    const controller = new AbortController();
    this.controller = controller;
    this.status.textContent = '正在查找这张地图上的笔记引用……';
    try {
      const pages = new Set(this.places.keys());
      const links = await this.options.readLinks(this.notebooks, [...pages], controller.signal);
      if (controller.signal.aborted) return;
      const stations = planReadingRoute(pageId, pages, links).map((id) => this.places.get(id)!);
      if (!stations.length) {
        this.status.textContent = '这篇笔记没有指向当前地图其他聚落的引用。';
        return;
      }
      this.invitation = invitation;
      const { layer, badges } = drawReadingRoute(svg, stations);
      this.layer = layer;
      this.options.fitRoute([...stations, ...badges]);
      this.list.replaceChildren(
        ...stations.map((station, index) => {
          const item = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          const role = document.createElement('span');
          role.textContent = stationRole(index, stations.length);
          button.append(role, document.createTextNode(station.title));
          button.onclick = () => {
            if (!this.options.openNote(station.pageId))
              this.status.textContent = '暂时无法打开这篇笔记。';
          };
          item.append(button);
          if (index > 0) {
            const note = document.createElement('small');
            const edge = links.find(
              (l) => l.sourceId === stations[index - 1].pageId && l.targetId === station.pageId,
            );
            note.textContent = edge?.directCount ? '上页引用了这篇笔记' : '上页引用了这里的内容块';
            item.append(note);
          }
          return item;
        }),
      );
      this.status.textContent = invitation
        ? '她把书签放在第一站。打开起点后，沿着虚线走走吧。'
        : '虚线表示笔记引用，从起点按编号阅读。';
    } catch {
      if (!controller.signal.aborted) {
        this.selector.value = '';
        this.status.textContent = '暂时无法读取笔记引用，请重新选择起点。';
      }
    } finally {
      if (this.controller === controller) this.controller = undefined;
    }
  }
}

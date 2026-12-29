import { required } from '../elements.js';
import {
  distanceSq,
  type WorldPoint,
  type WorldRect,
} from '../../features/world/domain/SpatialPrimitives.js';
import type { GenerateWorldMapCommand } from '../../features/world/application/generation/ChartSpec.js';
import type { SemanticRegion } from '../../features/world/application/semantics/WorldSemantics.js';
import type { RegionalNote } from '../../features/world/application/semantics/RegionalNotes.js';
import type { MapViewport, MapViewPosition } from './MapViewport.js';
import { mappedRegions } from './MapRegionalLoader.js';
import { MapDirectoryPanel } from './MapDirectoryPanel.js';
import {
  mapRegionLocations,
  showRegionEntrances,
  WORLD_SETTLEMENT_HIT,
} from './MapRegionEntrances.js';

interface RegionalDrawing {
  svg: string;
  regionalFrame?: WorldRect;
  notes: RegionalNote[];
  directoryPages: RegionalNote[];
}

interface RegionNavigationOptions {
  load(
    command: GenerateWorldMapCommand,
    regionId: string,
    signal: AbortSignal,
  ): Promise<RegionalDrawing>;
  say(message: string): void;
  onDrawingChange(regionId?: string): void;
  openNote(pageId: string): boolean;
  canExplore(): boolean;
}

/** Switch between the world drawing and a local view of that same map. */
export class MapRegionNavigation {
  private readonly element: HTMLElement;
  private readonly selector: HTMLSelectElement;
  private readonly back: HTMLButtonElement;
  private readonly directory: HTMLDetailsElement;
  private readonly exportButton: HTMLElement;
  private readonly directories: MapDirectoryPanel;
  private readonly guide: HTMLElement;
  private guideSeen = false;
  private worldPosition?: MapViewPosition;
  private controller?: AbortController;
  private world?: { svg: string; command: GenerateWorldMapCommand };
  private lastRegion?: { id: string; result: RegionalDrawing };
  private locations: ReturnType<typeof mapRegionLocations> = [];
  private exploration?: { id: string; controller: AbortController; timer: number };
  private exploredRegion?: string;
  private readonly exploredDrawings = new Map<string, RegionalDrawing>();

  constructor(
    panel: HTMLElement,
    private readonly viewport: MapViewport,
    private readonly options: RegionNavigationOptions,
  ) {
    this.element = required(panel, '.map-region-navigation');
    this.selector = required(this.element, 'select') as HTMLSelectElement;
    this.back = required(this.element, 'button') as HTMLButtonElement;
    this.directory = required(panel, '.map-regional-notes') as HTMLDetailsElement;
    this.exportButton = required(panel, '[data-export-image]');
    this.directories = new MapDirectoryPanel(panel, (pageId) => {
      if (!this.options.openNote(pageId)) this.options.say('无法打开对应笔记，请检查思源版本。');
    });
    this.guide = required(panel, '.map-first-guide');
    required(this.guide, 'button').onclick = () => this.dismissGuide();
    this.selector.onchange = () => {
      if (this.selector.value) void this.enter(this.selector.value);
      else this.returnToWorld();
    };
    this.back.onclick = () => this.returnToWorld();
    viewport.stageElement.addEventListener(
      'dblclick',
      (event) => {
        const target = (event.target as Element | null)?.closest(WORLD_SETTLEMENT_HIT);
        const page = target?.getAttribute('data-page-id');
        if (!page || viewport.isRegionFocused) return;
        const id = this.world?.command.semantics?.settlements.find(
          ({ pageId }) => pageId === page,
        )?.regionId;
        if (!id) return;
        event.stopImmediatePropagation();
        event.preventDefault();
        viewport.cancelPendingClick();
        this.openRegion(id);
      },
      { capture: true },
    );
    const activateRegion = (event: Event) => {
      const id = (event.target as Element | null)
        ?.closest('[data-map-action]')
        ?.getAttribute('data-map-action');
      if (!id) return;
      event.preventDefault();
      this.openRegion(id);
    };
    viewport.stageElement.addEventListener('click', activateRegion);
    viewport.stageElement.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') activateRegion(event);
    });
  }

  setWorld(svg: string, command?: GenerateWorldMapCommand): void {
    const regions = mappedRegions(command);
    this.clear();
    if (!command || !regions.length) {
      if (!this.viewport.stageElement.querySelector('[data-page-id]'))
        this.showGuide('这张地图还没有可打开的笔记。');
      return;
    }
    this.world = { svg, command };
    this.locations = mapRegionLocations(this.viewport.stageElement, command);
    this.selector.replaceChildren(new Option('进入区域…', ''), ...regions.map(regionOption));
    this.element.hidden = false;
    showRegionEntrances(this.viewport.stageElement, this.locations);
    if (!this.guideSeen) this.showGuide('滚轮放大可发现附近笔记，点击笔记图标打开原文。');
  }

  clear(): void {
    this.cancelExploration();
    this.exploredRegion = undefined;
    this.exploredDrawings.clear();
    this.locations = [];
    this.controller?.abort();
    this.controller = undefined;
    this.world = undefined;
    this.lastRegion = undefined;
    this.worldPosition = undefined;
    this.directories.setPages([]);
    this.guide.hidden = true;
    this.element.hidden = true;
    this.back.hidden = true;
    this.renderNotes([]);
    this.updateExportLabel(false);
  }

  explore(zoom: number, point: WorldPoint): void {
    const world = this.world;
    if (!world || this.worldPosition || !this.options.canExplore()) return;
    if (zoom < (this.exploredRegion ? 1.55 : 1.8)) {
      this.cancelExploration();
      if (this.exploredRegion) {
        this.viewport.show(world.svg, true);
        showRegionEntrances(this.viewport.stageElement, this.locations);
        this.directories.setPages([]);
        this.exploredRegion = undefined;
        this.options.onDrawingChange();
      }
      return;
    }
    if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return;
    const nearest = this.locations.reduce<(typeof this.locations)[number] | undefined>(
      (best, next) => (!best || distanceSq(point, next) < distanceSq(point, best) ? next : best),
      undefined,
    );
    if (!nearest || this.exploration?.id === nearest.id) return;
    this.cancelExploration();
    if (this.exploredRegion === nearest.id) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void this.showExploration(nearest.id, world.command, controller.signal);
    }, 170);
    this.exploration = { id: nearest.id, controller, timer };
  }

  private cancelExploration(): void {
    if (!this.exploration) return;
    window.clearTimeout(this.exploration.timer);
    this.exploration.controller.abort();
    this.exploration = undefined;
  }

  private async showExploration(
    id: string,
    command: GenerateWorldMapCommand,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      if (!this.options.canExplore()) return;
      const result =
        this.exploredDrawings.get(id) ?? (await this.options.load(command, id, signal));
      if (signal.aborted || !this.options.canExplore()) return;
      this.exploredDrawings.delete(id);
      this.exploredDrawings.set(id, result);
      if (this.exploredDrawings.size > 4) {
        const oldest = this.exploredDrawings.keys().next().value;
        if (oldest) this.exploredDrawings.delete(oldest);
      }
      this.viewport.show(result.svg, true);
      this.viewport.stageElement.dataset.mapScope = 'region';
      this.exploredRegion = id;
      this.directories.setPages(result.directoryPages, false);
      this.options.onDrawingChange();
    } catch {
      // Keep the current drawing usable when local detail is unavailable.
    } finally {
      if (!signal.aborted) this.exploration = undefined;
    }
  }

  private openRegion(regionId: string): void {
    this.selector.value = regionId;
    if (this.selector.value) void this.enter(regionId);
  }

  private showGuide(text: string): void {
    required(this.guide, 'span').textContent = text;
    this.guide.hidden = false;
  }

  private dismissGuide(): void {
    this.guideSeen = true;
    this.guide.hidden = true;
  }

  private async enter(regionId: string): Promise<void> {
    const world = this.world;
    const name = this.selector.selectedOptions[0]?.textContent;
    if (!world || !name) return;
    this.cancelExploration();
    this.worldPosition ??= this.viewport.viewPosition();
    this.dismissGuide();
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    this.back.hidden = false;
    this.viewport.setLoading(true);
    this.options.say(`正在读取「${name}」的目录和引用……`);
    try {
      const result =
        this.lastRegion?.id === regionId
          ? this.lastRegion.result
          : await this.options.load(world.command, regionId, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.regionalFrame) throw new Error('Missing regional frame');
      this.lastRegion = { id: regionId, result };
      this.viewport.show(result.svg);
      this.viewport.focusRegion(result.regionalFrame);
      this.renderNotes(result.notes);
      this.directories.setPages(result.directoryPages);
      this.updateExportLabel(true);
      this.options.onDrawingChange(regionId);
      this.options.say(`正在查看「${name}」`);
    } catch {
      if (controller.signal.aborted) return;
      this.returnToWorld(false);
      this.options.say('暂时无法打开这个区域，请稍后重试。');
    } finally {
      if (this.controller === controller) {
        this.controller = undefined;
        this.viewport.setLoading(false);
      }
    }
  }

  private returnToWorld(focus = true): void {
    this.controller?.abort();
    this.controller = undefined;
    if (!this.world) return;
    this.viewport.show(this.world.svg);
    showRegionEntrances(this.viewport.stageElement, this.locations);
    this.exploredRegion = undefined;
    if (this.worldPosition) this.viewport.restorePosition(this.worldPosition);
    this.worldPosition = undefined;
    this.directories.setPages([]);
    this.options.onDrawingChange();
    this.selector.value = '';
    this.back.hidden = true;
    this.renderNotes([]);
    this.updateExportLabel(false);
    if (focus) this.selector.focus({ preventScroll: true });
    this.options.say('正在查看地图总览');
  }

  private updateExportLabel(regional: boolean): void {
    this.exportButton.textContent = regional ? '导出大陆图' : '导出图片';
    this.exportButton.setAttribute('aria-label', regional ? '导出大陆图 SVG' : '导出大图 SVG');
  }

  private renderNotes(notes: readonly RegionalNote[]): void {
    this.directory.hidden = !notes.length;
    this.directory.open = false;
    required(this.directory, 'ul').replaceChildren(
      ...notes.map((note) => {
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'map-control';
        button.textContent = note.title;
        button.onclick = () => {
          if (!this.options.openNote(note.pageId))
            this.options.say('无法打开对应笔记，请检查思源版本。');
        };
        row.append(button);
        if (note.directory) {
          const path = document.createElement('span');
          path.textContent = note.directory;
          row.append(path);
        }
        return row;
      }),
    );
  }
}

function regionOption({ id, name }: SemanticRegion): HTMLOptionElement {
  return new Option(name, id);
}

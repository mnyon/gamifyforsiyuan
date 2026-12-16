import { required } from '../elements.js';
import type { WorldRect } from '../../features/world/domain/SpatialPrimitives.js';
import type { GenerateWorldMapCommand } from '../../features/world/application/generation/ChartSpec.js';
import type { SemanticRegion } from '../../features/world/application/semantics/WorldSemantics.js';
import type { RegionalNote } from '../../features/world/application/semantics/RegionalNotes.js';
import type { MapViewport } from './MapViewport.js';

interface RegionalDrawing {
  svg: string;
  regionalFrame?: WorldRect;
  notes: RegionalNote[];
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
}

/** Switch between the world drawing and a local view of that same map. */
export class MapRegionNavigation {
  private readonly element: HTMLElement;
  private readonly selector: HTMLSelectElement;
  private readonly back: HTMLButtonElement;
  private readonly directory: HTMLDetailsElement;
  private readonly exportButton: HTMLElement;
  private controller?: AbortController;
  private world?: { svg: string; command: GenerateWorldMapCommand };
  private lastRegion?: { id: string; result: RegionalDrawing };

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
    this.selector.onchange = () => {
      if (this.selector.value) void this.enter(this.selector.value);
      else this.returnToWorld();
    };
    this.back.onclick = () => this.returnToWorld();
  }

  setWorld(svg: string, command?: GenerateWorldMapCommand): void {
    const settlements = new Set(command?.semantics?.settlements.map(({ regionId }) => regionId));
    const anchors = new Set(command?.layout?.regions.map(({ regionId }) => regionId));
    const regions = command?.semantics?.regions.filter(
      ({ id, pageCount }) => pageCount && (settlements.has(id) || anchors.has(id)),
    );
    this.clear();
    if (!command || !regions?.length) return;
    this.world = { svg, command };
    this.selector.replaceChildren(new Option('选择区域…', ''), ...regions.map(regionOption));
    this.element.hidden = false;
  }

  clear(): void {
    this.controller?.abort();
    this.controller = undefined;
    this.world = undefined;
    this.lastRegion = undefined;
    this.element.hidden = true;
    this.back.hidden = true;
    this.renderNotes([]);
    this.updateExportLabel(false);
  }

  private async enter(regionId: string): Promise<void> {
    const world = this.world;
    const name = this.selector.selectedOptions[0]?.textContent;
    if (!world || !name) return;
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

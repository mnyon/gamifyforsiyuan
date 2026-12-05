import { required } from './elements.js';
import type { GamifyView } from './GamifyView.js';
import {
  MapCache,
  mapFingerprintCacheKey,
  mapCacheKey,
  type MapCacheStore,
} from '../features/world/application/cache/MapCache.js';
import { mapErrorMessage, type MapErrorPhase } from './MapError.js';
import { mapDebug } from './MapDebug.js';
import { filterAtlas } from './MapFilter.js';
import type { Timings } from '../features/world/application/shared/GenerationTelemetry.js';
import type { NoteAtlas } from '../features/world/domain/NoteAtlas.js';
import {
  collectNoteAtlas,
  createWorldSnapshot,
  createSiYuanPost,
  createWorldMapGenerator,
  parseWorldSnapshot,
  readNoteAtlasFingerprint,
  readNoteLinksBetween,
  toWorldMapCommand,
  WorldWorkerClient,
  type GenerateWorldMapCommand,
} from '../features/world/index.js';

export interface MapPanelToggle {
  (open: boolean): void;
}

interface MapDevApi {
  refresh(): void;
  resetView(): void;
  exportSvg(): void;
  exportPng(): void;
  exportLarge(): void;
  exportSnapshot(): void;
  importSnapshot(value: unknown): void;
  print(): void;
  toggleFullscreen(): void;
  showFilters(show?: boolean): void;
  filters(): unknown;
  setFilters(notebooks?: string[], tags?: string[]): void;
}

const SNAPSHOT_TTL = 5 * 60_000;
const PERSISTENT_CACHE_TTL = 30 * 24 * 60 * 60_000;

/** Inline panel in the main card that renders a note-driven FancyWorld map. */
export class MapPanel {
  private readonly trigger: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly viewport: HTMLElement;
  private readonly status: HTMLElement;
  private readonly tooltip: HTMLElement;
  private readonly filters: HTMLElement;
  private readonly fullscreenButton: HTMLButtonElement;
  private readonly generator = createWorldMapGenerator();
  private readonly worker = new WorldWorkerClient();
  private readonly cache: MapCache;
  private busy = false;
  private run = 0;
  private controller?: AbortController;
  private clickTimer?: number;
  private lastCommand?: GenerateWorldMapCommand;
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private drag?: {
    pointerId: number;
    x: number;
    y: number;
    panX: number;
    panY: number;
    moved: boolean;
  };
  private suppressClick = false;
  private lastSvg?: string;
  private lastHit?: string;
  private mapSize?: { width: number; height: number };
  private observer?: ResizeObserver;
  private snapshot?: {
    svg: string;
    timings: Timings;
    pages: number;
    references: number;
    storedAt: number;
    summary?: string;
  };
  private currentAtlas?: NoteAtlas;
  private selectedNotebooks = new Set<string>();
  private selectedTags = new Set<string>();
  private filterController?: AbortController;
  private filterRun = 0;
  private devFiltersVisible = false;
  private devApi?: MapDevApi;
  private immersive = false;

  constructor(
    private readonly root: ShadowRoot,
    private readonly view: GamifyView,
    private readonly onToggle: MapPanelToggle,
    cacheStore?: MapCacheStore,
  ) {
    this.cache = new MapCache(PERSISTENT_CACHE_TTL, cacheStore);
    this.trigger = required(root, '.map-toggle');
    this.panel = required(root, '.map-panel');
    this.stage = required(this.panel, '.map-stage');
    this.viewport = required(this.panel, '.map-viewport');
    this.status = required(this.panel, '.map-status');
    this.tooltip = required(this.panel, '.map-tooltip');
    this.filters = required(this.panel, '.map-filters');
    this.fullscreenButton = required(this.panel, '[data-fullscreen]') as HTMLButtonElement;
    required(this.panel, '[data-zoom-out]').onclick = () => this.zoomBy(1 / 1.25);
    required(this.panel, '[data-zoom-in]').onclick = () => this.zoomBy(1.25);
    required(this.panel, '[data-export-image]').onclick = () => this.exportImage();
    this.fullscreenButton.onclick = () => this.setImmersive(!this.immersive);
    required(this.panel, '[data-close]').onclick = () => this.close(true);
    this.trigger.onclick = () => {
      if (this.isOpen) this.close(true);
      else void this.open();
    };

    this.stage.addEventListener(
      'wheel',
      (event) => {
        if (!this.canvas()) return;
        if ((event.target as Element | null)?.closest?.('.map-zoom')) return;
        event.preventDefault();
        this.hideTooltip();
        this.zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.15 : 1 / 1.15);
      },
      { passive: false },
    );
    this.stage.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !this.canvas()) return;
      if ((event.target as Element | null)?.closest?.('.map-zoom')) return;
      this.hideTooltip();
      this.drag = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        panX: this.panX,
        panY: this.panY,
        moved: false,
      };
      this.stage.setPointerCapture(event.pointerId);
      this.stage.classList.add('dragging');
    });
    this.stage.addEventListener('pointermove', (event) => {
      const drag = this.drag;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 3) drag.moved = true;
      if (!drag.moved) return;
      this.panX = drag.panX + dx;
      this.panY = drag.panY + dy;
      this.clampPan();
      this.applyTransform();
    });
    const endDrag = (event: PointerEvent) => {
      const drag = this.drag;
      if (!drag || drag.pointerId !== event.pointerId) return;
      this.drag = undefined;
      this.stage.classList.remove('dragging');
      if (drag.moved) {
        this.suppressClick = true;
        setTimeout(() => {
          this.suppressClick = false;
        }, 250);
      }
    };
    this.stage.addEventListener('pointerup', endDrag);
    this.stage.addEventListener('pointercancel', endDrag);
    this.stage.addEventListener('click', (event) => {
      if (this.suppressClick) {
        this.suppressClick = false;
        return;
      }
      if (this.clickTimer) {
        clearTimeout(this.clickTimer);
        this.clickTimer = undefined;
      }
      const target = (event.target as Element | null)?.closest?.('[data-page-id]');
      const pageId = target?.getAttribute('data-page-id');
      mapDebug('click', {
        target: (event.target as Element | null)?.tagName ?? null,
        pageId: pageId ?? null,
        title: target?.getAttribute('data-title') ?? null,
      });
      if (event.detail > 1) return;
      if (!pageId) return;
      this.clickTimer = window.setTimeout(() => {
        this.clickTimer = undefined;
        const opened = this.view.openNote(pageId);
        mapDebug('open-note', { pageId, opened });
        if (!opened) this.say('无法打开对应笔记，请检查思源版本。');
      }, 220);
    });
    this.stage.addEventListener('dblclick', (event) => {
      if ((event.target as Element | null)?.closest?.('.map-zoom')) return;
      if (this.clickTimer) {
        clearTimeout(this.clickTimer);
        this.clickTimer = undefined;
      }
      const target = (event.target as Element | null)?.closest?.('[data-title]');
      if (!target) {
        this.resetView();
        return;
      }
      const rect = target.getBoundingClientRect();
      this.focusAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 2.5);
      mapDebug('focus', {
        title: target.getAttribute('data-title'),
        zoom: 2.5,
      });
      event.preventDefault();
    });
    this.stage.addEventListener('pointermove', (event) => {
      if (this.drag?.moved) {
        this.hideTooltip();
        return;
      }
      const target = (event.target as Element | null)?.closest?.('[data-title]');
      if (!target) {
        if (this.lastHit) {
          this.lastHit = undefined;
          mapDebug('hit:leave');
        }
        this.hideTooltip();
        return;
      }
      const hit = target.getAttribute('data-page-id') + '|' + target.getAttribute('data-title');
      if (hit !== this.lastHit) {
        this.lastHit = hit;
        mapDebug('hit', {
          tag: target.tagName,
          pageId: target.getAttribute('data-page-id'),
          title: target.getAttribute('data-title'),
          meta: target.getAttribute('data-meta'),
        });
      }
      this.showTooltip(target, event.clientX, event.clientY);
    });
    this.stage.addEventListener('pointerleave', () => this.hideTooltip());
    this.panel.addEventListener('keydown', (event) => {
      if (this.panel.hidden) return;
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        this.zoomBy(1.25);
      } else if (event.key === '-') {
        event.preventDefault();
        this.zoomBy(1 / 1.25);
      } else if (event.key === '0') {
        event.preventDefault();
        this.resetView();
      }
    });
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.applyTransform());
      this.observer.observe(this.stage);
    }
    this.devApi = {
      refresh: () => {
        if (this.busy) {
          this.say('正在读取笔记，请稍后再刷新。');
          return;
        }
        void this.open(true);
      },
      resetView: () => this.resetView(),
      exportSvg: () => this.exportSvg(),
      exportPng: () => void this.exportPng(),
      exportLarge: () => void this.exportLargeSvg(),
      exportSnapshot: () => this.exportSnapshot(),
      importSnapshot: (value) => void this.importSnapshot(value),
      print: () => this.printMap(),
      toggleFullscreen: () => this.setImmersive(!this.immersive),
      showFilters: (show = true) => {
        this.devFiltersVisible = show;
        this.filters.hidden = !show;
        mapDebug('dev:show-filters', { show });
      },
      filters: () => this.filterOptions(),
      setFilters: (notebooks, tags) => this.setDevFilters(notebooks, tags),
    };
    (globalThis as { __gamifyMapDev?: MapDevApi }).__gamifyMapDev = this.devApi;
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  private say(message: string): void {
    this.status.textContent = message;
  }

  private reveal(): void {
    this.trigger.setAttribute('aria-expanded', 'true');
    this.panel.hidden = false;
    this.onToggle(true);
    this.stage.focus({ preventScroll: true });
  }

  private canvas(): HTMLElement | null {
    return this.viewport.querySelector<HTMLElement>('.map-canvas');
  }

  private applyTransform(): void {
    const svg = this.viewport.querySelector<SVGSVGElement>('.map-canvas svg');
    if (!svg || !this.mapSize) return;
    const stageWidth = this.stage.clientWidth;
    const stageHeight = this.stage.clientHeight;
    if (!stageWidth || !stageHeight) return;
    const viewWidth = this.mapSize.width / this.zoom;
    const viewHeight = this.mapSize.height / this.zoom;
    const x = (-this.panX / this.zoom) * (this.mapSize.width / stageWidth);
    const y = (-this.panY / this.zoom) * (this.mapSize.height / stageHeight);
    svg.setAttribute('viewBox', `${x} ${y} ${viewWidth} ${viewHeight}`);
  }

  private clampPan(): void {
    const rect = this.stage.getBoundingClientRect();
    const maxX = (this.zoom - 1) * rect.width;
    const maxY = (this.zoom - 1) * rect.height;
    this.panX = Math.min(0, Math.max(-maxX, this.panX));
    this.panY = Math.min(0, Math.max(-maxY, this.panY));
  }

  private zoomAt(clientX: number, clientY: number, factor: number): void {
    if (!this.canvas()) {
      this.say('请先生成地图。');
      return;
    }
    const rect = this.stage.getBoundingClientRect();
    const next = Math.max(1, Math.min(4, this.zoom * factor));
    if (next === this.zoom) return;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const ratio = next / this.zoom;
    this.panX = x - (x - this.panX) * ratio;
    this.panY = y - (y - this.panY) * ratio;
    this.zoom = next;
    this.clampPan();
    this.applyTransform();
  }

  private zoomBy(factor: number): void {
    const rect = this.stage.getBoundingClientRect();
    this.zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }

  private focusAt(clientX: number, clientY: number, zoom: number): void {
    if (!this.canvas()) return;
    const rect = this.stage.getBoundingClientRect();
    const next = Math.max(1, Math.min(4, zoom));
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const originalX = (x - this.panX) / this.zoom;
    const originalY = (y - this.panY) / this.zoom;
    this.zoom = next;
    this.panX = rect.width / 2 - originalX * next;
    this.panY = rect.height / 2 - originalY * next;
    this.clampPan();
    this.applyTransform();
  }

  private resetView(): void {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.applyTransform();
  }

  private hideTooltip(): void {
    this.tooltip.hidden = true;
    this.tooltip.replaceChildren();
  }

  private showTooltip(target: Element, clientX: number, clientY: number): void {
    const title = target.getAttribute('data-title')?.trim();
    if (!title) {
      this.hideTooltip();
      return;
    }
    const meta = target.getAttribute('data-meta')?.trim();
    const heading = document.createElement('strong');
    heading.textContent = title;
    this.tooltip.replaceChildren(heading);
    if (meta) {
      const detail = document.createElement('span');
      detail.textContent = meta;
      this.tooltip.append(detail);
    }
    this.tooltip.hidden = false;
    const panelRect = this.panel.getBoundingClientRect();
    let x = clientX - panelRect.left + 12;
    let y = clientY - panelRect.top + 12;
    x = Math.max(8, Math.min(x, this.panel.clientWidth - this.tooltip.offsetWidth - 8));
    y = Math.max(8, Math.min(y, this.panel.clientHeight - this.tooltip.offsetHeight - 8));
    this.tooltip.style.left = x + 'px';
    this.tooltip.style.top = y + 'px';
  }

  private downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private setImmersive(value: boolean): void {
    this.immersive = value;
    this.panel.classList.toggle('immersive', value);
    this.fullscreenButton.textContent = value ? '退出全屏' : '全屏';
    this.fullscreenButton.setAttribute('aria-label', value ? '退出全屏' : '全屏查看地图');
    mapDebug('fullscreen', { value });
    setTimeout(() => this.applyTransform(), 0);
    if (value) this.stage.focus({ preventScroll: true });
  }

  exitImmersive(): boolean {
    if (!this.immersive) return false;
    this.setImmersive(false);
    return true;
  }

  private exportImage(): void {
    if (!this.lastSvg) {
      this.say('请先生成地图。');
      return;
    }
    if (this.lastCommand) {
      void this.exportLargeSvg();
      return;
    }
    this.exportSvg();
  }

  private exportSvg(): void {
    if (!this.lastSvg) {
      this.say('请先生成地图。');
      return;
    }
    this.downloadBlob(new Blob([this.lastSvg], { type: 'image/svg+xml' }), 'note-world.svg');
    this.say('已导出 SVG。');
  }

  private async exportPng(): Promise<void> {
    if (!this.lastSvg) {
      this.say('请先生成地图。');
      return;
    }
    this.say('正在导出 PNG……');
    let source: string | undefined;
    try {
      source = URL.createObjectURL(new Blob([this.lastSvg], { type: 'image/svg+xml' }));
      const image = new Image();
      const loaded = new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('无法读取地图 SVG'));
      });
      image.src = source;
      await loaded;

      const match = /<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/.exec(this.lastSvg);
      const width = Number(match?.[1] ?? 640);
      const height = Number(match?.[2] ?? 400);
      const canvas = document.createElement('canvas');
      const ratio = 2;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('浏览器不支持 PNG 导出');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG 编码失败');
      this.downloadBlob(blob, 'note-world.png');
      this.say('已导出 PNG。');
    } catch {
      this.say('PNG 导出失败，请改用 SVG。');
    } finally {
      if (source) URL.revokeObjectURL(source);
    }
  }

  private async exportLargeSvg(): Promise<void> {
    if (!this.lastCommand) {
      this.say('请先生成地图。');
      return;
    }
    this.say('正在生成大图……');
    this.stage.classList.add('loading');
    try {
      const command: GenerateWorldMapCommand = {
        ...this.lastCommand,
        width: 1280,
        height: 800,
      };
      const progress = (message: string) => this.say(message);
      let generated = await this.worker.generate(command, { onProgress: progress });
      if (!generated) {
        generated = await this.generator.generateAsync(command, { onProgress: progress });
      }
      this.downloadBlob(
        new Blob([generated.svg], { type: 'image/svg+xml' }),
        'note-world-large.svg',
      );
      this.say('已导出大图 SVG。');
    } catch {
      this.say('大图导出失败，请稍后重试。');
    } finally {
      this.stage.classList.remove('loading');
    }
  }

  private exportSnapshot(): void {
    const command = this.lastCommand;
    if (!command) {
      this.say('请先生成地图。');
      return;
    }
    const snapshot = createWorldSnapshot(command);
    this.downloadBlob(
      new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }),
      'note-world.snapshot.json',
    );
    mapDebug('snapshot-export', { seed: command.seed });
    this.say('已导出快照（seed + semantics + options）。');
  }

  private async importSnapshot(value: unknown): Promise<void> {
    if (this.busy) {
      this.say('正在读取笔记，请稍后再载入快照。');
      return;
    }
    let parsed = value;
    if (typeof value === 'string') {
      try {
        parsed = JSON.parse(value);
      } catch {
        this.say('快照不是有效的 JSON 文件。');
        return;
      }
    }
    const snapshot = parseWorldSnapshot(parsed);
    if (!snapshot) {
      this.say('快照格式或版本不正确。');
      return;
    }

    this.filterController?.abort();
    this.filterController = undefined;
    this.filterRun++;
    this.currentAtlas = undefined;
    this.filters.hidden = true;
    this.stage.classList.add('loading');
    this.say('正在载入快照……');
    const progress = (message: string) => this.say(message);
    try {
      let generated = await this.worker.generate(snapshot.command, { onProgress: progress });
      if (!generated) {
        generated = await this.generator.generateAsync(snapshot.command, {
          onProgress: progress,
        });
      }
      const { svg, timings } = generated;
      const pages = snapshot.command.semantics?.settlements.length ?? 0;
      const references = snapshot.command.semantics?.routes.length ?? 0;
      const summary = `已载入快照 · ${pages} 聚落 · ${references} 路线`;
      this.lastCommand = snapshot.command;
      this.snapshot = {
        svg,
        timings,
        pages,
        references,
        storedAt: Date.now(),
        summary,
      };
      this.show(svg, pages, references, timings, false, summary);
      mapDebug('snapshot-import', {
        seed: snapshot.command.seed,
        pages,
        references,
      });
    } catch (error) {
      this.stage.classList.remove('loading');
      this.say('快照载入失败：' + (error instanceof Error ? error.message : String(error)));
    }
  }

  private printMap(): void {
    const svg = this.lastSvg;
    if (!svg) {
      this.say('请先生成地图。');
      return;
    }
    const win = window.open('', '_blank');
    if (!win) {
      this.say('浏览器阻止了打印窗口，请允许弹出窗口。');
      return;
    }
    const rawTitle = this.lastCommand?.title ?? '笔记世界';
    const title = rawTitle.replace(
      /[&<>"']/g,
      (char) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&apos;',
        })[char]!,
    );
    win.document.open();
    win.document.write(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  html, body { margin: 0; padding: 0; background: #f4ecd8; }
  body { display: flex; align-items: center; justify-content: center; min-height: 100vh; }
  svg { display: block; width: 100%; height: auto; max-height: 100vh; }
</style>
</head>
<body>${svg}</body>
</html>`);
    win.document.close();
    win.focus();
    mapDebug('print', { title: rawTitle });
    setTimeout(() => win.print(), 300);
    this.say('已打开打印视图。');
  }

  private renderFilters(atlas: NoteAtlas): void {
    const tagCounts = new Map<string, number>();
    for (const page of atlas.pages) {
      for (const tag of page.tags ?? []) {
        const value = tag.trim();
        if (value) tagCounts.set(value, (tagCounts.get(value) ?? 0) + 1);
      }
    }
    const tags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .slice(0, 10);
    const show = atlas.notebooks.length > 1 || tags.length > 0;
    if (!show) {
      this.filters.hidden = true;
      return;
    }

    this.selectedNotebooks = new Set(atlas.notebooks.map((notebook) => notebook.id));
    this.selectedTags = new Set();
    this.filters.replaceChildren();

    const row = (
      title: string,
      entries: { id: string; name: string }[],
      selected: Set<string>,
    ): void => {
      const line = document.createElement('div');
      line.className = 'map-filter-row';
      const heading = document.createElement('strong');
      heading.textContent = title;
      line.append(heading);
      for (const entry of entries) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = selected.has(entry.id);
        input.addEventListener('change', () => {
          if (input.checked) selected.add(entry.id);
          else selected.delete(entry.id);
          void this.applyFilters(atlas);
        });
        const text = document.createElement('span');
        text.textContent = entry.name;
        label.append(input, text);
        line.append(label);
      }
      this.filters.append(line);
    };

    row(
      '笔记本',
      atlas.notebooks.map((notebook) => ({ id: notebook.id, name: notebook.name })),
      this.selectedNotebooks,
    );
    if (tags.length) {
      row(
        '标签',
        tags.map(([tag]) => ({ id: tag, name: tag })),
        this.selectedTags,
      );
    }
    this.filters.hidden = !this.devFiltersVisible;
  }

  private filterOptions(): unknown {
    const atlas = this.currentAtlas;
    if (!atlas) return null;
    const tags = new Set<string>();
    for (const page of atlas.pages) {
      for (const tag of page.tags ?? []) {
        const value = tag.trim();
        if (value) tags.add(value);
      }
    }
    return {
      notebooks: atlas.notebooks.map((notebook) => ({
        id: notebook.id,
        name: notebook.name,
      })),
      tags: [...tags].sort(),
    };
  }

  private setDevFilters(notebooks?: string[], tags?: string[]): void {
    const atlas = this.currentAtlas;
    if (!atlas) {
      this.say('请先生成或刷新地图。');
      return;
    }
    this.selectedNotebooks = new Set(notebooks ?? atlas.notebooks.map((notebook) => notebook.id));
    this.selectedTags = new Set(tags ?? []);
    this.devFiltersVisible = true;
    this.filters.hidden = false;
    mapDebug('dev:set-filters', {
      notebooks: [...this.selectedNotebooks],
      tags: [...this.selectedTags],
    });
    void this.applyFilters(atlas);
  }

  private async applyFilters(atlas: NoteAtlas): Promise<void> {
    if (this.currentAtlas !== atlas) return;
    this.filterController?.abort();
    const run = ++this.filterRun;
    const controller = new AbortController();
    this.filterController = controller;
    const active = () =>
      run === this.filterRun &&
      this.currentAtlas === atlas &&
      !this.view.destroyed &&
      !controller.signal.aborted;

    const filtered = filterAtlas(atlas, this.selectedNotebooks, this.selectedTags);
    const pages = filtered.pages;
    if (!pages.length) {
      this.viewport.replaceChildren();
      this.stage.classList.remove('loading');
      this.say('没有符合筛选的笔记。');
      return;
    }

    mapDebug('filter', {
      notebooks: this.selectedNotebooks.size,
      tags: this.selectedTags.size,
      pages: pages.length,
    });

    this.stage.classList.add('loading');
    this.say('正在应用筛选……');
    const progress = (message: string) => {
      if (active()) this.say(message);
    };
    let phase: MapErrorPhase = 'collect';
    try {
      const initial = toWorldMapCommand(filtered, { width: 640, height: 400 });
      const selected = initial.semantics?.settlements.map((settlement) => settlement.pageId) ?? [];
      let references = filtered.references;
      if (!atlas.references.length) {
        this.say(`正在读取筛选后的聚落引用（${selected.length} 个聚落）……`);
        try {
          references = await readNoteLinksBetween(
            createSiYuanPost(),
            filtered.notebooks.map((notebook) => notebook.id),
            selected,
            {
              onProgress: progress,
              shouldStop: () => !active(),
            },
          );
        } catch (error) {
          if ((error as Error).name === 'AbortError') throw error;
          mapDebug('filter-references-failed', {
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
      if (!active()) return;

      const filteredAtlas: NoteAtlas = {
        ...filtered,
        references,
        referenceCount: references.length,
      };
      const command = toWorldMapCommand(filteredAtlas, { width: 640, height: 400 });
      this.lastCommand = command;
      const cacheKey = mapCacheKey(filteredAtlas, {
        width: 640,
        height: 400,
        seed: command.seed,
      });
      const cached = await this.cache.load(cacheKey);
      if (!active()) return;
      if (cached) {
        this.snapshot = {
          svg: cached.svg,
          timings: cached.timings,
          pages: pages.length,
          references: references.length,
          storedAt: Date.now(),
        };
        this.show(cached.svg, pages.length, references.length, cached.timings, true);
        return;
      }

      phase = 'generate';
      let generated: { svg: string; timings: Timings } | undefined;
      try {
        generated = await this.worker.generate(command, {
          signal: controller.signal,
          onProgress: progress,
        });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
      }
      if (!active()) return;
      if (!generated) {
        generated = await this.generator.generateAsync(command, {
          signal: controller.signal,
          onProgress: progress,
        });
      }
      if (!active()) return;

      const { svg, timings } = generated;
      this.snapshot = {
        svg,
        timings,
        pages: pages.length,
        references: references.length,
        storedAt: Date.now(),
      };
      this.show(svg, pages.length, references.length, timings, false);
      void this.cache.save(cacheKey, svg, timings, Date.now(), command);
    } catch (error) {
      if (!active()) return;
      this.stage.classList.remove('loading');
      this.say(mapErrorMessage(error, { phase }));
    }
  }

  private show(
    svg: string,
    pages: number,
    references: number,
    timings: Timings,
    cached: boolean,
    summary?: string,
  ): void {
    this.hideTooltip();
    const size = /<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/.exec(svg);
    this.mapSize = {
      width: Number(size?.[1] ?? 640),
      height: Number(size?.[2] ?? 400),
    };
    const holder = document.createElement('div');
    holder.className = 'map-canvas';
    holder.innerHTML = svg;
    this.viewport.replaceChildren(holder);
    mapDebug('show', {
      pages,
      references,
      cached,
      hitTargets: holder.querySelectorAll('[data-page-id]').length,
    });
    this.lastSvg = svg;
    this.stage.classList.remove('loading');
    this.resetView();
    this.say(
      summary ??
        `${cached ? '已从缓存加载' : '已生成'} · ${pages} 篇笔记 · ${references} 条引用 · ${Math.round(timings.draw ?? 0)} ms`,
    );
  }

  async open(force = false): Promise<void> {
    if (!force && this.snapshot && Date.now() - this.snapshot.storedAt <= SNAPSHOT_TTL) {
      mapDebug('snapshot-hit', { pages: this.snapshot.pages });
      this.reveal();
      this.show(
        this.snapshot.svg,
        this.snapshot.pages,
        this.snapshot.references,
        this.snapshot.timings,
        true,
        this.snapshot.summary,
      );
      return;
    }
    if (this.busy) {
      mapDebug('background-wait', { hasSnapshot: Boolean(this.snapshot) });
      this.reveal();
      if (this.snapshot) {
        this.show(
          this.snapshot.svg,
          this.snapshot.pages,
          this.snapshot.references,
          this.snapshot.timings,
          true,
          this.snapshot.summary,
        );
      } else {
        this.stage.classList.add('loading');
        this.say('正在后台准备地图……');
      }
      return;
    }
    this.filterController?.abort();
    this.filterController = undefined;
    this.filterRun++;
    this.currentAtlas = undefined;
    this.filters.hidden = true;
    this.lastCommand = undefined;
    const run = ++this.run;
    const controller = new AbortController();
    this.controller = controller;
    const active = () => run === this.run && !this.view.destroyed && !controller.signal.aborted;
    this.busy = true;
    this.trigger.disabled = true;
    this.reveal();
    this.stage.classList.add('loading');
    this.lastSvg = undefined;
    this.say('正在检查地图缓存……');
    let phase: MapErrorPhase = 'collect';

    try {
      const post = createSiYuanPost();
      const progress = (message: string) => {
        if (active()) this.say(message);
      };
      let fingerprintKey: string | undefined;
      try {
        const fingerprint = await readNoteAtlasFingerprint(post, {
          shouldStop: () => !active(),
        });
        if (!active()) return;
        fingerprintKey = mapFingerprintCacheKey(fingerprint.digest, {
          width: 640,
          height: 400,
        });
        if (!force) {
          const cached = await this.cache.load(fingerprintKey);
          if (!active()) return;
          if (cached) {
            this.lastCommand = cached.command;
            this.snapshot = {
              svg: cached.svg,
              timings: cached.timings,
              pages: fingerprint.pageCount,
              references: fingerprint.referenceCount,
              storedAt: Date.now(),
            };
            this.show(
              cached.svg,
              fingerprint.pageCount,
              fingerprint.referenceCount,
              cached.timings,
              true,
            );
            mapDebug('fingerprint-cache-hit', {
              pages: fingerprint.pageCount,
              references: fingerprint.referenceCount,
            });
            return;
          }
        }
        mapDebug('fingerprint-miss', {
          pages: fingerprint.pageCount,
          references: fingerprint.referenceCount,
          forced: force,
        });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
        // Fingerprinting is an optimisation. Older kernels or unusual
        // workspaces must still be able to collect and generate normally.
        mapDebug('fingerprint-failed', {
          message: error instanceof Error ? error.message : String(error),
        });
      }
      if (!active()) return;

      this.say('正在采集思源笔记……');
      const atlas = await collectNoteAtlas(post, {
        references: 'summary',
        onProgress: progress,
        shouldStop: () => !active(),
      });
      if (!active()) return;
      if (!atlas.pages.length) {
        this.viewport.replaceChildren();
        this.stage.classList.remove('loading');
        this.currentAtlas = undefined;
        this.filters.hidden = true;
        this.say('没有采集到笔记，无法生成地图。');
        return;
      }
      this.currentAtlas = atlas;
      this.renderFilters(atlas);

      const initial = toWorldMapCommand(atlas, { width: 640, height: 400 });
      const cacheKey = mapCacheKey(atlas, {
        width: 640,
        height: 400,
        seed: initial.seed,
      });
      const cached = force ? undefined : await this.cache.load(cacheKey);
      if (!active()) return;
      if (cached) {
        this.lastCommand = cached.command;
        this.snapshot = {
          svg: cached.svg,
          timings: cached.timings,
          pages: atlas.pages.length,
          references: atlas.referenceCount ?? atlas.references.length,
          storedAt: Date.now(),
        };
        this.show(
          cached.svg,
          atlas.pages.length,
          atlas.referenceCount ?? atlas.references.length,
          cached.timings,
          true,
        );
        if (fingerprintKey)
          void this.cache.save(
            fingerprintKey,
            cached.svg,
            cached.timings,
            Date.now(),
            cached.command,
          );
        return;
      }

      const selected = initial.semantics?.settlements.map((settlement) => settlement.pageId) ?? [];
      this.say(`正在读取聚落之间的引用（${selected.length} 个聚落）……`);
      const references = await readNoteLinksBetween(
        post,
        atlas.notebooks.map((notebook) => notebook.id),
        selected,
        {
          onProgress: progress,
          shouldStop: () => !active(),
        },
      );
      if (!active()) return;

      this.say(`正在生成地图（${atlas.pages.length} 篇笔记）……`);
      phase = 'generate';
      const command = toWorldMapCommand({ ...atlas, references }, { width: 640, height: 400 });
      this.lastCommand = command;
      const generationProgress = (message: string) => {
        if (active()) this.say(message);
      };
      let generated: { svg: string; timings: Timings } | undefined;
      try {
        generated = await this.worker.generate(command, {
          signal: controller.signal,
          onProgress: generationProgress,
        });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
      }
      if (!active()) return;
      if (!generated) {
        generated = await this.generator.generateAsync(command, {
          signal: controller.signal,
          onProgress: generationProgress,
        });
      }
      if (!active()) return;

      const { svg, timings } = generated;
      this.snapshot = {
        svg,
        timings,
        pages: atlas.pages.length,
        references: atlas.referenceCount ?? atlas.references.length,
        storedAt: Date.now(),
      };
      this.show(
        svg,
        atlas.pages.length,
        atlas.referenceCount ?? atlas.references.length,
        timings,
        false,
      );
      void this.cache.save(fingerprintKey ?? cacheKey, svg, timings, Date.now(), command);
    } catch (error) {
      if (!active()) return;
      this.viewport.replaceChildren();
      this.stage.classList.remove('loading');
      this.lastSvg = undefined;
      this.say(
        mapErrorMessage(error, {
          phase,
        }),
      );
    } finally {
      if (run === this.run) {
        this.busy = false;
        this.trigger.disabled = false;
      }
    }
  }

  close(restoreFocus = false): boolean {
    if (this.immersive) this.setImmersive(false);
    if (this.clickTimer) {
      clearTimeout(this.clickTimer);
      this.clickTimer = undefined;
    }
    this.trigger.disabled = false;
    this.stage.classList.remove('loading');
    this.hideTooltip();
    this.lastSvg = undefined;
    this.resetView();
    if (this.panel.hidden) return false;
    this.panel.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.viewport.replaceChildren();
    this.onToggle(false);
    if (restoreFocus) this.trigger.focus();
    return true;
  }

  destroy(): void {
    const global = globalThis as { __gamifyMapDev?: MapDevApi };
    if (global.__gamifyMapDev === this.devApi) delete global.__gamifyMapDev;
    this.devApi = undefined;
    this.immersive = false;
    this.panel.classList.remove('immersive');
    this.run++;
    if (this.clickTimer) {
      clearTimeout(this.clickTimer);
      this.clickTimer = undefined;
    }
    this.controller?.abort();
    this.controller = undefined;
    this.busy = false;
    this.worker.terminate();
    this.cache.clear();
    this.filterController?.abort();
    this.filterController = undefined;
    this.filterRun++;
    this.currentAtlas = undefined;
    this.filters.hidden = true;
    this.lastCommand = undefined;
    this.observer?.disconnect();
    this.observer = undefined;
    this.snapshot = undefined;
    this.panel.hidden = true;
    this.viewport.replaceChildren();
    this.trigger.disabled = false;
    this.trigger.onclick = null;
  }
}

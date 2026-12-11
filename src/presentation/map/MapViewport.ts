import { required } from '../elements.js';
import { mapDebug, type MapDebugTargetKind } from '../MapDebug.js';

export interface MapViewportOptions {
  openNote(pageId: string): boolean;
  say(message: string): void;
}

/**
 * Owns map DOM interaction: zoom, pan, tooltips, note opening and fullscreen.
 * Generation/caching and the developer API stay in `MapPanel`.
 */
export class MapViewport {
  private readonly stage: HTMLElement;
  private readonly viewport: HTMLElement;
  private readonly tooltip: HTMLElement;
  private readonly fullscreenButton: HTMLButtonElement;
  private readonly legend: HTMLDetailsElement;
  private clickTimer?: number;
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
  private lastHit?: Element;
  private mapSize?: { width: number; height: number };
  private observer?: ResizeObserver;
  private immersive = false;

  constructor(
    private readonly panel: HTMLElement,
    private readonly options: MapViewportOptions,
  ) {
    this.stage = required(panel, '.map-stage');
    this.viewport = required(panel, '.map-viewport');
    this.tooltip = required(panel, '.map-tooltip');
    this.fullscreenButton = required(panel, '[data-fullscreen]') as HTMLButtonElement;
    this.legend = required(panel, '.map-legend') as HTMLDetailsElement;
    required(panel, '[data-zoom-out]').onclick = () => this.zoomBy(1 / 1.25);
    required(panel, '[data-zoom-in]').onclick = () => this.zoomBy(1.25);
    this.fullscreenButton.onclick = () => this.setImmersive(!this.immersive);
    this.bindInteractions();
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.applyTransform());
      this.observer.observe(this.stage);
    }
  }

  get stageElement(): HTMLElement {
    return this.stage;
  }

  get isImmersive(): boolean {
    return this.immersive;
  }

  setLoading(value: boolean): void {
    this.stage.classList.toggle('loading', value);
  }

  show(svg: string): void {
    this.hideTooltip();
    const holder = document.createElement('div');
    holder.className = 'map-canvas';
    holder.innerHTML = svg;
    const drawing = holder.querySelector('svg');
    this.mapSize = {
      width: Number(drawing?.getAttribute('width')) || 640,
      height:
        Number(drawing?.getAttribute('data-map-height') ?? drawing?.getAttribute('height')) || 400,
    };
    drawing?.setAttribute('height', String(this.mapSize.height));
    drawing?.querySelector('.map-legend-divider')?.remove();
    const legend = drawing?.querySelector('.map-legend-sheet');
    legend?.removeAttribute('x');
    legend?.removeAttribute('y');
    required(this.legend, '.map-legend-content').replaceChildren(...(legend ? [legend] : []));
    this.legend.hidden = !legend;
    this.viewport.replaceChildren(holder);
    this.setLoading(false);
    this.resetView();
  }

  clear(): void {
    this.viewport.replaceChildren();
    required(this.legend, '.map-legend-content').replaceChildren();
    this.legend.hidden = true;
    this.legend.open = this.immersive;
    this.hideTooltip();
  }

  cancelPendingClick(): void {
    if (this.clickTimer) {
      clearTimeout(this.clickTimer);
      this.clickTimer = undefined;
    }
    this.suppressClick = false;
    this.drag = undefined;
    this.stage.classList.remove('dragging');
  }

  resetView(): void {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.applyTransform();
  }

  zoomBy(factor: number): void {
    const rect = this.stage.getBoundingClientRect();
    this.zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }

  setImmersive(value: boolean): void {
    this.immersive = value;
    this.panel.classList.toggle('immersive', value);
    this.legend.open = value;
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

  destroy(): void {
    this.cancelPendingClick();
    this.observer?.disconnect();
    this.observer = undefined;
    this.clear();
    this.immersive = false;
    this.panel.classList.remove('immersive');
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
    const displayScale = Math.min(stageWidth / viewWidth, stageHeight / viewHeight);
    this.stage.classList.toggle('map-labels-compact', displayScale < 0.85);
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
      this.options.say('请先生成地图。');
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

  private bindInteractions(): void {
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
      if ((event.target as Element | null)?.closest?.('.map-zoom, .map-story-marker')) return;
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
      const openStarted = Date.now();
      mapDebug('click', {
        hit: Boolean(target),
        targetKind: targetKind(event.target),
      });
      if (event.detail > 1) return;
      if (!pageId) return;
      this.clickTimer = window.setTimeout(() => {
        this.clickTimer = undefined;
        const opened = this.options.openNote(pageId);
        mapDebug('open-note', { opened, durationMs: Date.now() - openStarted });
        if (!opened) this.options.say('无法打开对应笔记，请检查思源版本。');
      }, 220);
    });
    this.stage.addEventListener('dblclick', (event) => {
      if ((event.target as Element | null)?.closest?.('.map-zoom, .map-story-marker')) return;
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
        hit: true,
        targetKind: targetKind(target),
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
      if (target !== this.lastHit) {
        this.lastHit = target;
        mapDebug('hit', {
          hit: true,
          targetKind: targetKind(target),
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
  }
}

function targetKind(target: EventTarget | null): MapDebugTargetKind {
  const element = target instanceof Element ? target : null;
  if (element?.closest('.map-zoom')) return 'zoom';
  if (element?.closest('.map-story-marker')) return 'story';
  if (element?.closest('[data-page-id]')) return 'page';
  if (element?.closest('svg')) return 'map';
  return 'other';
}

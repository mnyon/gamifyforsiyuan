import type { Timings } from '../../features/world/application/shared/GenerationTelemetry.js';
import type { WorldChronicle } from '../../features/world/application/chronicle/RenderWorldChronicle.js';
import { mapDebug } from '../MapDebug.js';
import type { MapViewport } from './MapViewport.js';
import type { MapSnapshot } from './types.js';

/** Owns the status line, map viewport and handoff to the world journal. */
export class MapResultView {
  private readonly status: HTMLElement;

  constructor(
    private readonly panel: HTMLElement,
    private readonly viewport: MapViewport,
    private readonly onShow: (svg: string, chronicle?: WorldChronicle) => void,
  ) {
    this.status = required(panel, '.map-status');
  }

  say(message: string): void {
    this.status.textContent = message;
  }

  showSnapshot(snapshot: MapSnapshot): void {
    const { svg, pages, references, timings, summary, chronicle } = snapshot;
    this.show(svg, pages, references, timings, true, summary, chronicle);
  }

  show(
    svg: string,
    pages: number,
    references: number,
    timings: Timings,
    cached: boolean,
    summary?: string,
    chronicle?: WorldChronicle,
  ): void {
    this.viewport.show(svg);
    this.onShow(svg, chronicle);
    mapDebug('show', {
      pages,
      references,
      cached,
      hitTargets: this.panel.querySelectorAll('.map-canvas [data-page-id]').length,
      durationMs: Math.round(timings.draw ?? 0),
    });
    this.say(
      summary ??
        `${cached ? '已从缓存加载' : '已生成'} · ${pages} 篇笔记 · ${references} 条引用 · ${Math.round(timings.draw ?? 0)} ms`,
    );
  }
}

function required(root: HTMLElement, selector: string): HTMLElement {
  const node = root.querySelector<HTMLElement>(selector);
  if (!node) throw new Error('地图面板缺少元素：' + selector);
  return node;
}

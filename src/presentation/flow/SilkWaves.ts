import {
  activityFlowFromDays,
  type ActivityFlow,
} from '../../features/progress/domain/ActivityFlow.js';
import { calendarDay } from '../../features/progress/domain/TodoProgress.js';
import {
  localActivityDays,
  type ActivityLedgerSnapshot,
} from '../../features/progress/domain/ActivityLedger.js';
import type { ProgressState } from '../../features/progress/domain/types.js';
import { calculateMotion, drawFlow } from './FlowRenderer.js';
import { resolveFlowProfile, type FlowProfile } from './profiles.js';

export const FLOW_DISCLOSURE = `
  <details class="flow-vitals">
    <summary>
      <strong>今日活跃</strong>
      <span class="flow-band" role="img" aria-label="活跃强度：静水"><canvas class="flow-canvas" aria-hidden="true"></canvas></span>
      <span class="flow-state"></span>
    </summary>
    <div class="flow-detail">
      <div class="flow-counts">
        <span>新增<b class="flow-inserted"></b></span>
        <span>删除<b class="flow-deleted"></b></span>
        <span>完成待办<b class="flow-todos"></b></span>
      </div>
      <p>和近期相比，今天增删的文字越多，水波越高。完成待办会给水波添一点暖色。</p>
      <small>打开面板和每个整点刷新 · 波形不影响奖励</small>
    </div>
  </details>`;

const HOUR_MS = 3600000;
const FRAME_MS = 1000 / 30;
const EMPTY_FLOW: ActivityFlow = { intensity: 0, richness: 0, depth: 0, completion: 0 };

/**
 * A quiet canvas band that replaces the health meter. The drawing itself is
 * continuous, but its signal is refreshed at most once per hour (and when the
 * card opens), so editing never produces a distracting real-time reaction.
 */
export class SilkWaves {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly stateLabel: HTMLElement;
  private readonly media = matchMedia('(prefers-reduced-motion: reduce)');
  private profile: FlowProfile = resolveFlowProfile();
  private flow: ActivityFlow = EMPTY_FLOW;
  private state?: ProgressState;
  private activity?: ActivityLedgerSnapshot;
  private lastRefresh = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private time = 0.8;
  private lastFrame = 0;
  private frame = 0;
  private refreshTimer = 0;
  private open = false;
  private enabled = false;
  private readonly resizeObserver?: ResizeObserver;
  private readonly onResize = () => this.resize();
  private readonly onMediaChange = () => {
    if (this.media.matches) this.stop();
    else this.start();
    this.draw();
  };
  private readonly onVisibilityChange = () => {
    if (document.hidden) {
      this.stop();
      return;
    }
    this.refresh();
    this.start();
  };

  constructor(
    private readonly host: HTMLElement,
    private readonly band: HTMLElement,
    stateLabel: HTMLElement,
  ) {
    const canvas = band.querySelector<HTMLCanvasElement>('.flow-canvas');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) throw new Error('缺少界面元素：.flow-canvas');
    this.canvas = canvas;
    this.ctx = ctx;
    this.stateLabel = stateLabel;
    const details = band.closest('details');
    if (details)
      details.onkeydown = (event) => {
        if (event.key !== 'Escape' || event.isComposing || !details.open) return;
        event.preventDefault();
        details.open = false;
        details.querySelector('summary')?.focus();
      };
    this.band.dataset.profile = this.profile.id;
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(band);
    } else {
      window.addEventListener('resize', this.onResize);
    }
    this.media.addEventListener('change', this.onMediaChange);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.resize();
    this.applyFlow();
    this.scheduleRefresh();
  }

  get profileId() {
    return this.profile.id;
  }

  setProfile(id?: string | null) {
    this.profile = resolveFlowProfile(id);
    this.band.dataset.profile = this.profile.id;
    this.draw();
  }

  setOpen(open: boolean) {
    this.open = open;
    if (!open) {
      this.stop();
      return;
    }
    this.resize();
    this.refresh();
    this.start();
  }

  setEnabled(enabled: boolean) {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      const details = this.band.closest('details');
      if (details) details.open = false;
      this.stop();
      return;
    }
    this.refresh();
    this.start();
  }

  update(state: ProgressState, activity?: ActivityLedgerSnapshot, now = Date.now()) {
    const activityChanged = activity !== this.activity;
    this.state = state;
    this.activity = activity;
    if (activityChanged || !this.lastRefresh || now - this.lastRefresh >= HOUR_MS)
      this.refresh(now);
  }

  private scheduleRefresh() {
    window.clearTimeout(this.refreshTimer);
    const delay = HOUR_MS - (Date.now() % HOUR_MS) + 250;
    this.refreshTimer = window.setTimeout(() => {
      this.refresh();
      this.scheduleRefresh();
    }, delay);
  }

  private refresh(now = Date.now()) {
    this.lastRefresh = now;
    const days = this.activity?.days ?? (this.state ? localActivityDays(this.state, now) : {});
    this.flow = activityFlowFromDays(days, now);
    const today = days[calendarDay(now)];
    const counts = this.band.closest('details')?.querySelector('.flow-counts');
    if (counts) {
      for (const key of ['inserted', 'deleted', 'todos'] as const) {
        const element = counts.querySelector('.flow-' + key);
        if (element) element.textContent = (today?.[key] ?? 0) + (key === 'todos' ? ' 项' : ' 字');
      }
    }
    this.applyFlow();
    this.draw();
  }

  private applyFlow() {
    const label =
      this.flow.intensity < 0.18
        ? this.flow.richness > 0.25
          ? '微澜'
          : '静水'
        : this.flow.intensity < 0.45
          ? '微澜'
          : this.flow.intensity < 0.72
            ? '流动'
            : '丰盈';
    this.stateLabel.textContent = label;
    this.band.setAttribute('aria-label', `活跃强度：${label}`);
  }

  private isActive() {
    return this.open && this.enabled && !document.hidden && !this.media.matches;
  }

  private start() {
    if (this.frame || !this.isActive()) return;
    this.lastFrame = 0;
    this.frame = requestAnimationFrame(this.tick);
  }

  private stop() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.lastFrame = 0;
  }

  private tick = (now: number) => {
    this.frame = 0;
    if (!this.isActive()) {
      this.draw();
      return;
    }
    if (this.lastFrame && now - this.lastFrame < FRAME_MS) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    const delta = this.lastFrame ? Math.min(64, now - this.lastFrame) : 16.67;
    this.lastFrame = now;
    this.time += (delta / 1000) * calculateMotion(this.profile, this.flow).speed;
    this.draw();
    this.frame = requestAnimationFrame(this.tick);
  };

  private resize() {
    const rect = this.band.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.width = rect.width;
    this.height = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.draw();
  }

  private draw() {
    if (!this.width || !this.height) return;
    drawFlow(
      this.ctx,
      this.width,
      this.height,
      this.time,
      this.flow,
      this.profile,
      this.host.dataset.theme === 'light' ? 'light' : 'dark',
    );
  }

  destroy() {
    this.stop();
    this.resizeObserver?.disconnect();
    if (!this.resizeObserver) window.removeEventListener('resize', this.onResize);
    this.media.removeEventListener('change', this.onMediaChange);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.clearTimeout(this.refreshTimer);
  }
}

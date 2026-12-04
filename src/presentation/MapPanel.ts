import { required } from './elements.js';
import type { GamifyView } from './GamifyView.js';
import {
  collectNoteAtlas,
  createSiYuanPost,
  createWorldMapGenerator,
  toWorldMapCommand,
} from '../features/world/index.js';

export interface MapPanelToggle {
  (open: boolean): void;
}

/** Inline panel in the main card that renders a note-driven FancyWorld map. */
export class MapPanel {
  private readonly trigger: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly status: HTMLElement;
  private readonly generator = createWorldMapGenerator();
  private busy = false;

  constructor(
    private readonly root: ShadowRoot,
    private readonly view: GamifyView,
    private readonly onToggle: MapPanelToggle,
  ) {
    this.trigger = required(root, '.map-toggle');
    this.panel = required(root, '.map-panel');
    this.stage = required(this.panel, '.map-stage');
    this.status = required(this.panel, '.map-status');
    required(this.panel, '[data-close]').onclick = () => this.close(true);
    this.trigger.onclick = () => {
      if (this.isOpen) this.close(true);
      else void this.open();
    };
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  private say(message: string): void {
    this.status.textContent = message;
  }

  async open(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.trigger.disabled = true;
    this.trigger.setAttribute('aria-expanded', 'true');
    this.panel.hidden = false;
    this.onToggle(true);
    this.say('正在采集思源笔记……');

    try {
      const atlas = await collectNoteAtlas(createSiYuanPost());
      if (this.view.destroyed) return;
      if (!atlas.pages.length) {
        this.stage.replaceChildren();
        this.say('没有采集到笔记，无法生成地图。');
        return;
      }

      this.say(`正在生成地图（${atlas.pages.length} 篇笔记）……`);
      await new Promise<void>((resolve) => this.view.later(resolve, 0));
      if (this.view.destroyed) return;

      const command = toWorldMapCommand(atlas, { width: 640, height: 400 });
      const { svg, timings } = this.generator.generate(command, (message) => this.say(message));
      if (this.view.destroyed) return;

      const holder = document.createElement('div');
      holder.className = 'map-canvas';
      holder.innerHTML = svg;
      this.stage.replaceChildren(holder);
      this.say(
        `已生成 · ${atlas.pages.length} 篇笔记 · ${atlas.references.length} 条引用 · ${Math.round(timings.draw ?? 0)} ms`,
      );
    } catch (error) {
      if (this.view.destroyed) return;
      this.stage.replaceChildren();
      this.say(error instanceof Error ? error.message : String(error));
    } finally {
      this.busy = false;
      this.trigger.disabled = false;
    }
  }

  close(restoreFocus = false): boolean {
    if (this.panel.hidden) return false;
    this.panel.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.stage.replaceChildren();
    this.onToggle(false);
    if (restoreFocus) this.trigger.focus();
    return true;
  }

  destroy(): void {
    this.close();
    this.trigger.onclick = null;
  }
}

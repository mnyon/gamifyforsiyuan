/**
 * Compares two manually saved world snapshots in a modal map preview.
 * The comparison owns its Worker and artwork and leaves the live map intact.
 */
import type { GenerateWorldMapCommand, WorldMapGenerator } from '../../features/world/index.js';
import { parseWorldSnapshot, WorldWorkerClient } from '../../features/world/index.js';
import {
  compatibleWorldEditions,
  type EvolutionChangeKind,
  type WorldEvolutionSummary,
} from '../../features/world/application/snapshot/WorldEvolution.js';
import { input, required } from '../elements.js';

const MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024;
const SECTION_NAMES = { settlements: '聚落', roads: '道路', regions: '区域' };
const CHANGE_NAMES: Record<EvolutionChangeKind, string> = {
  added: '新增',
  changed: '变化',
  removed: '移除',
};

export class MapEvolutionView {
  private readonly worker = new WorldWorkerClient();
  private readonly dialog = document.createElement('dialog');
  private readonly form: HTMLFormElement;
  private readonly older: HTMLInputElement;
  private readonly newer: HTMLInputElement;
  private readonly submit: HTMLButtonElement;
  private readonly save: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly result: HTMLElement;
  private readonly preview: HTMLImageElement;
  private readonly changes: HTMLElement;
  private readonly imprint: HTMLInputElement;
  private controller?: AbortController;
  private current?: GenerateWorldMapCommand;
  private svg?: string;
  private imageUrl?: string;

  constructor(
    panel: HTMLElement,
    private readonly generator: WorldMapGenerator,
    snapshot: {
      save(command: GenerateWorldMapCommand): void;
      refresh(): Promise<boolean>;
    },
  ) {
    this.dialog.className = 'map-evolution';
    this.dialog.setAttribute('aria-labelledby', 'map-evolution-heading');
    this.dialog.innerHTML = `
      <header>
        <h3 id="map-evolution-heading">版本对照</h3>
        <button type="button" class="secondary" data-done>返回地图</button>
      </header>
      <form>
        <p>先保存旧版。改动笔记后更新地图，保存新版，再依次载入两份快照。</p>
        <div class="map-evolution-actions">
          <button type="button" class="secondary" data-refresh-map>更新当前地图</button>
          <button type="button" class="secondary" data-save-snapshot>保存当前快照</button>
          <span role="status" data-save-status></span>
        </div>
        <div class="map-evolution-files">
          <label>旧版快照<input name="older" type="file" accept=".json,application/json" required></label>
          <label>新版快照<input name="newer" type="file" accept=".json,application/json" required></label>
          <button type="submit" class="secondary">对照地图</button>
        </div>
      </form>
      <p class="map-evolution-status" role="status"></p>
      <div class="map-evolution-result" hidden>
        <div class="map-evolution-art">
          <img alt="叠印旧版轮廓的地图版本对照">
          <label><input type="checkbox" checked>显示旧版淡墨</label>
          <p>青墨标示新增与变化，褐色淡墨保留旧版轮廓。</p>
        </div>
        <section aria-label="变化清单"></section>
      </div>`;
    panel.append(this.dialog);
    this.form = required(this.dialog, 'form');
    this.older = input(this.form, 'older');
    this.newer = input(this.form, 'newer');
    this.submit = this.form.querySelector<HTMLButtonElement>('[type="submit"]')!;
    this.save = this.form.querySelector<HTMLButtonElement>('[data-save-snapshot]')!;
    this.status = required(this.dialog, '.map-evolution-status');
    this.result = required(this.dialog, '.map-evolution-result');
    this.preview = this.result.querySelector('img')!;
    this.changes = required(this.result, 'section');
    this.imprint = this.result.querySelector('input')!;

    required(panel, '[data-compare-world]').onclick = () => {
      if (!this.dialog.open) this.dialog.showModal();
    };
    required(this.dialog, '[data-done]').onclick = () => this.close();
    this.dialog.oncancel = (event) => {
      event.preventDefault();
      this.close();
    };
    this.dialog.onkeydown = (event) => {
      if (event.key === 'Escape') event.stopPropagation();
    };
    this.form.onchange = () => {
      this.resetPreview();
      this.status.textContent = '';
    };
    this.form.onsubmit = (event) => {
      event.preventDefault();
      void this.compare();
    };
    this.save.onclick = () => {
      if (!this.current) return;
      snapshot.save(this.current);
      required(this.form, '[data-save-status]').textContent = '已导出当前地图快照。';
    };
    const refresh = this.form.querySelector<HTMLButtonElement>('[data-refresh-map]')!;
    const saveStatus = required(this.form, '[data-save-status]');
    refresh.onclick = async () => {
      refresh.disabled = true;
      saveStatus.textContent = '正在更新当前地图……';
      try {
        saveStatus.textContent = (await snapshot.refresh())
          ? '地图已更新，可以保存新版。'
          : '暂时无法更新地图，请稍后重试。';
      } catch {
        saveStatus.textContent = '暂时无法更新地图，请稍后重试。';
      } finally {
        refresh.disabled = false;
      }
    };
    this.imprint.onchange = () => this.showImage();
    this.setCurrent(undefined);
  }

  setCurrent(command: GenerateWorldMapCommand | undefined): void {
    this.current = command?.layout && command.semantics ? command : undefined;
    this.save.disabled = !this.current;
  }

  close(): void {
    if (!this.dialog.open) return;
    this.dialog.close();
    this.form.reset();
    this.imprint.checked = true;
    this.status.textContent = '';
    required(this.form, '[data-save-status]').textContent = '';
    this.resetPreview();
    this.worker.terminate();
  }

  private resetPreview(): void {
    this.controller?.abort();
    this.controller = undefined;
    this.submit.disabled = false;
    this.result.hidden = true;
    this.svg = undefined;
    this.preview.removeAttribute('src');
    this.changes.replaceChildren();
    this.releaseImage();
  }

  private releaseImage(): void {
    if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
    this.imageUrl = undefined;
  }

  private showImage(): void {
    if (!this.svg) return;
    const svg = this.imprint.checked
      ? this.svg
      : this.svg.replace('</svg>', '<style>.map-evolution-imprint{display:none}</style></svg>');
    this.releaseImage();
    // An SVG image keeps its definitions separate from those of the live map.
    this.imageUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    this.preview.src = this.imageUrl;
  }

  private showChanges(summary: WorldEvolutionSummary): number {
    let total = 0;
    for (const key of ['settlements', 'roads', 'regions'] as const) {
      const changes = summary[key];
      total += changes.length;
      if (!changes.length) continue;
      const title = document.createElement('h4');
      title.textContent = `${SECTION_NAMES[key]}（${changes.length}）`;
      const list = document.createElement('ul');
      for (const { kind, name } of changes) {
        const item = document.createElement('li');
        const label = document.createElement('span');
        label.dataset.change = kind;
        label.textContent = CHANGE_NAMES[kind];
        item.append(label, name);
        list.append(item);
      }
      this.changes.append(title, list);
    }
    return total;
  }

  private async compare(): Promise<void> {
    const older = this.older.files?.[0];
    const newer = this.newer.files?.[0];
    if (!older || !newer) return;
    this.resetPreview();
    const controller = new AbortController();
    this.controller = controller;
    const { signal } = controller;
    this.submit.disabled = true;
    const say = (message: string) => {
      if (!signal.aborted) this.status.textContent = message;
    };
    try {
      say('正在读取两份快照……');
      const [before, after] = await Promise.all([readSnapshot(older), readSnapshot(newer)]);
      if (signal.aborted) return;
      if (!before || !after) {
        say(!before ? '旧版快照格式不正确或超过 16 MB。' : '新版快照格式不正确或超过 16 MB。');
        return;
      }
      if (!compatibleWorldEditions(before.command, after.command)) {
        say('快照无法对照。请选择同一世界生成的两版语义地图。');
        return;
      }
      const options = { before: before.command, signal, onProgress: say };
      const generated =
        (await this.worker.generate(after.command, options)) ??
        (await this.generator.generateAsync(after.command, options));
      if (signal.aborted) return;
      if (!generated.evolution) throw new Error('Missing map evolution summary');
      this.svg = generated.svg;
      this.showImage();
      const count = this.showChanges(generated.evolution);
      this.result.hidden = false;
      say(count ? `发现 ${count} 项地图变化。` : '两版的聚落、道路和区域一致。');
    } catch {
      say('无法还原快照中的地图。请重新选择有效的快照。');
    } finally {
      if (!signal.aborted) this.submit.disabled = false;
    }
  }
}

async function readSnapshot(file: File) {
  if (file.size > MAX_SNAPSHOT_BYTES) return null;
  try {
    return parseWorldSnapshot(JSON.parse(await file.text()));
  } catch {
    return null;
  }
}

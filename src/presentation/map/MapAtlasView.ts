/**
 * Opens a read-only edition of the current map. Regional pages are generated on
 * demand and belong to this dialog's session, along with its export selection.
 */
import { mountHistory, mountTravelNotes, type TravelNotes } from './MapHistory.js';
import type { WorldChronicle } from '../../features/world/application/chronicle/RenderWorldChronicle.js';
import type { SemanticRegion } from '../../features/world/application/semantics/WorldSemantics.js';
import type { NoteAtlas } from '../../features/world/domain/NoteAtlas.js';
import type { GenerateWorldMapCommand } from '../../features/world/index.js';
import { required } from '../elements.js';
import {
  createAtlasFile,
  regionFolio,
  renderAtlasFolio,
  type AtlasFolio,
} from './MapAtlasFolio.js';
import { downloadMapFile } from './MapExporter.js';
import { mappedRegions, type MapRegionalLoader } from './MapRegionalLoader.js';

const OVERVIEW = '大陆总览';

interface AtlasWorld {
  svg: string;
  chronicle?: WorldChronicle;
  title?: string;
  command?: GenerateWorldMapCommand;
  atlas?: NoteAtlas;
}

export class MapAtlasView {
  private readonly dialog = document.createElement('dialog');
  private readonly trigger: HTMLButtonElement;
  private readonly contents: HTMLSelectElement;
  private readonly previous: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly download: HTMLButtonElement;
  private readonly retry: HTMLButtonElement;
  private readonly clouds: HTMLInputElement;
  private readonly status: HTMLElement;
  private readonly page: HTMLElement;
  private readonly folios = new Map<number, AtlasFolio>();
  private current?: AtlasWorld;
  private edition?: AtlasWorld;
  private regions: SemanticRegion[] = [];
  private controller?: AbortController;
  private imageUrl?: string;
  private index = 0;

  constructor(
    panel: HTMLElement,
    private readonly loader: MapRegionalLoader,
    private readonly enterRegion: (id: string) => void,
    history?: import('../../features/world/adapters/LocalWorldHistory.js').LocalWorldHistory,
    notes?: TravelNotes,
  ) {
    this.dialog.className = 'map-atlas';
    this.dialog.setAttribute('aria-labelledby', 'map-atlas-heading');
    this.dialog.innerHTML = `
      <header>
        <h3 id="map-atlas-heading">世界志</h3>
        <button type="button" class="secondary" data-return>返回地图</button>
      </header>
      <nav aria-label="翻阅世界志">
        <div class="map-atlas-turn">
          <label>目录 <select></select></label>
          <button type="button" class="secondary" data-previous>上一页</button>
          <button type="button" class="secondary" data-next>下一页</button>
        </div>
        <div class="map-atlas-tools">
          <label><input type="checkbox">页边淡云</label>
          <button type="button" class="secondary" data-download>导出离线地图册</button>
          <span data-collected></span>
        </div>
      </nav>
      <p class="map-atlas-status" role="status"></p>
      <button type="button" class="secondary" data-retry hidden>重试区域页</button>
      <div class="map-atlas-page"></div>`;
    panel.append(this.dialog);
    if (notes) mountTravelNotes(this.dialog, notes);
    if (history) mountHistory(this.dialog, history);
    this.trigger = panel.querySelector<HTMLButtonElement>('[data-open-atlas]')!;
    this.contents = required(this.dialog, 'select');
    this.previous = this.button('[data-previous]');
    this.next = this.button('[data-next]');
    this.retry = this.button('[data-retry]');
    this.download = this.button('[data-download]');
    this.clouds = required(this.dialog, 'input');
    this.status = required(this.dialog, '.map-atlas-status');
    this.page = required(this.dialog, '.map-atlas-page');
    this.trigger.onclick = () => this.open();
    this.button('[data-return]').onclick = () => this.close();
    this.dialog.oncancel = (event) => {
      event.preventDefault();
      this.close();
    };
    this.dialog.onkeydown = (event) => {
      if (event.key === 'Escape') event.stopPropagation();
    };
    this.contents.onchange = () => void this.turn(this.contents.selectedIndex);
    this.previous.onclick = () => void this.turn(this.index - 1);
    this.next.onclick = () => void this.turn(this.index + 1);
    this.retry.onclick = () => void this.turn(this.index);
    this.clouds.onchange = () => this.dialog.toggleAttribute('data-clouds', this.clouds.checked);
    this.download.onclick = () => this.export();
    this.setWorld(undefined);
  }

  setWorld(world: AtlasWorld | undefined): void {
    this.current = world;
    this.trigger.hidden = !world;
  }

  close(): void {
    if (!this.dialog.open) return;
    this.dialog.close();
    this.controller?.abort();
    this.controller = undefined;
    this.loader.terminate();
    this.edition = undefined;
    this.regions = [];
    this.folios.clear();
    this.clearPage();
  }

  private button(selector: string): HTMLButtonElement {
    return this.dialog.querySelector<HTMLButtonElement>(selector)!;
  }

  private open(): void {
    const world = this.current;
    if (!world || this.dialog.open) return;
    this.edition = world;
    this.regions = mappedRegions(world.command);
    this.folios.set(0, {
      title: OVERVIEW,
      svg: world.svg,
      heading: world.chronicle ? '卷首记' : undefined,
      summary: world.chronicle?.summary,
      paragraphs: world.chronicle?.paragraphs,
    });
    this.contents.replaceChildren(
      new Option(OVERVIEW),
      ...this.regions.map(({ name }) => new Option(name)),
    );
    this.clouds.checked = false;
    this.dialog.removeAttribute('data-clouds');
    this.dialog.showModal();
    this.contents.focus();
    void this.turn(0);
  }

  private clearPage(): void {
    this.page.replaceChildren();
    if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
    this.imageUrl = undefined;
  }

  private show(folio: AtlasFolio): void {
    this.imageUrl = URL.createObjectURL(new Blob([folio.svg], { type: 'image/svg+xml' }));
    const article = renderAtlasFolio(folio, this.imageUrl);
    const region = this.regions[this.index - 1];
    if (region && this.edition === this.current) {
      const visit = document.createElement('button');
      visit.type = 'button';
      visit.className = 'map-control atlas-visit';
      visit.textContent = '在地图上探索「' + region.name + '」';
      visit.onclick = () => {
        const active = this.edition === this.current;
        this.close();
        if (active) this.enterRegion(region.id);
      };
      article.append(visit);
    }
    this.page.append(article);
    this.status.textContent = '';
    this.updateCollected();
  }

  private async turn(index: number): Promise<void> {
    const edition = this.edition;
    if (!edition || index < 0 || index > this.regions.length) return;
    this.controller?.abort();
    this.controller = undefined;
    this.index = index;
    this.contents.selectedIndex = index;
    this.previous.disabled = index === 0;
    this.next.disabled = index === this.regions.length;
    this.retry.hidden = true;
    this.clearPage();
    const folio = this.folios.get(index);
    if (folio) {
      this.show(folio);
      return;
    }
    const region = this.regions[index - 1];
    if (!edition.command || !region) return;
    const controller = new AbortController();
    this.controller = controller;
    this.status.textContent = `正在绘制「${region.name}」……`;
    try {
      const drawing = await this.loader.load(
        edition.command,
        region.id,
        edition.atlas,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (!drawing.regionalFrame) throw new Error('Missing regional frame');
      const page = regionFolio(
        region,
        drawing.svg,
        drawing.regionalFrame,
        drawing.notes,
        drawing.chronicleFacts.regions.find(({ id }) => id === region.id),
      );
      this.folios.set(index, page);
      this.show(page);
    } catch {
      if (controller.signal.aborted) return;
      this.status.textContent = `暂时无法绘制「${region.name}」。`;
      this.retry.hidden = false;
    } finally {
      if (this.controller === controller) this.controller = undefined;
    }
  }

  private updateCollected(): void {
    required(this.dialog, '[data-collected]').textContent = this.regions.length
      ? `已收录 ${this.folios.size} / ${this.regions.length + 1} 页 · 翻阅区域页即可收录`
      : '已收录 1 页';
  }

  private export(): void {
    const edition = this.edition;
    if (!edition) return;
    const pages = [...this.folios].sort(([a], [b]) => a - b).map(([, folio]) => folio);
    const worldTitle = edition.chronicle?.title ?? edition.title;
    const title = worldTitle ? `${worldTitle} · 世界志` : '世界志';
    try {
      downloadMapFile(createAtlasFile(title, pages, this.clouds.checked), 'note-world-atlas.html');
      this.status.textContent = `已导出 ${pages.length} 页地图册。`;
    } catch {
      this.status.textContent = '地图册导出失败，请稍后重试。';
    }
  }
}

import type { SemanticRegion } from '../../features/world/application/semantics/WorldSemantics.js';
import { required } from '../elements.js';

/** Search the same eligible notebooks as the map labels, including crowded regions. */
export class MapRegionIndex {
  readonly trigger: HTMLElement;
  private readonly dialog = document.createElement('dialog');
  private readonly query: HTMLInputElement;
  private readonly results: HTMLElement;
  private regions: SemanticRegion[] = [];
  private recent: string[] = [];
  current?: string;

  constructor(
    panel: HTMLElement,
    private readonly choose: (id: string) => void,
  ) {
    this.trigger = required(panel, '[data-region-index]');
    this.dialog.className = 'region-index';
    this.dialog.setAttribute('aria-labelledby', 'region-index-title');
    this.dialog.innerHTML = `<div class="region-index-head"><h3 id="region-index-title">区域索引</h3><button class="map-control" type="button">返回地图</button></div>
     <input type="search" placeholder="搜索区域名称" aria-label="搜索区域名称">
     <small role="status"></small><div class="region-options"></div>`;
    panel.append(this.dialog);
    this.query = required(this.dialog, 'input');
    this.results = required(this.dialog, '.region-options');
    this.trigger.onclick = () => {
      this.query.value = '';
      this.render();
      this.dialog.showModal();
      this.query.focus();
    };
    required(this.dialog, 'button').onclick = () => this.close();
    this.dialog.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!e.isComposing && this.query.value) {
          e.preventDefault();
          this.query.value = '';
          this.render();
          this.query.focus();
        }
      }
      if (e.isComposing) return;
      if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      const rows = [...this.results.querySelectorAll('button')];
      if (e.key === 'Enter' && e.target === this.query) {
        e.preventDefault();
        rows[0]?.click();
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = rows.indexOf(e.target as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : -1);
        if (next < 0) this.query.focus();
        else rows[next]?.focus();
      }
    };
    this.dialog.oncancel = (event) => {
      event.preventDefault();
      this.close();
    };
    this.query.oninput = () => this.render();
  }

  reset(regions: SemanticRegion[]) {
    this.close();
    this.regions = regions;
    this.current = undefined;
    this.trigger.hidden = !regions.length;
  }
  close() {
    if (this.dialog.open) this.dialog.close();
    this.results.replaceChildren();
    this.query.value = '';
  }
  name(id: string) {
    return this.regions.find((r) => r.id === id)?.name;
  }
  visited(id: string) {
    this.current = id;
    this.recent = [id, ...this.recent.filter((r) => r !== id)].slice(0, 3);
  }
  private render() {
    const normalized = (s: string) => s.normalize('NFKC').trim().toLowerCase();
    const query = normalized(this.query.value);
    const matches = this.regions.filter((r) => normalized(r.name).includes(query));
    const recent = query ? [] : this.recent.flatMap((id) => matches.filter((r) => id === r.id));
    required(this.dialog, 'small').textContent = matches.length
      ? `${matches.length} 个区域${recent.length ? ' · 最近访问排在前面' : ''}`
      : '没有匹配的区域，换个名称试试';
    this.results.replaceChildren(
      ...[...recent, ...matches.filter((r) => !recent.includes(r))].map((r) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.dataset.regionId = r.id;
        row.setAttribute('aria-label', r.name);
        if (r.id === this.current) row.setAttribute('aria-current', 'location');
        const name = document.createElement('span');
        name.textContent = r.name;
        const count = document.createElement('small');
        count.textContent = (r.id === this.current ? '当前 · ' : '') + r.pageCount + ' 篇';
        row.append(name, count);
        row.onclick = () => {
          this.close();
          this.choose(r.id);
        };
        return row;
      }),
    );
    this.results.scrollTop = 0;
  }
}

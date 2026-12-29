import { Wardrobe } from './Wardrobe.js';
import type { WardrobePort } from '../application/ports.js';
import { CatalogSearch } from './CatalogSearch.js';
import { required } from '../../../presentation/elements.js';
import { buildAvatar } from '../../../presentation/avatar.js';
import { inventoryItems, previewBattleGear } from '../application/projections.js';
import type { InventoryItem } from '../domain/types.js';
import type { AdventureView } from './AdventureView.js';

/** The adventure bag: browse owned items and equip/unequip battle gear. */
export class BagPanel {
  category = 'all';
  selected?: string;
  private readonly search: CatalogSearch;
  private items: InventoryItem[] = [];
  private readonly slots = new Map<InventoryItem, HTMLButtonElement>();
  readonly room?: Wardrobe;
  constructor(
    private readonly host: AdventureView,
    port?: WardrobePort,
  ) {
    if (port) this.room = new Wardrobe(host, port);
    const tabs = required(host.root, '.bag-tabs');
    this.search = new CatalogSearch(tabs, '搜索背包物品', () => this.renderItems(true));
    for (const [key, title] of [
      ['all', '全部'],
      ['gear', '装备'],
      ['food', '食物'],
      ['other', '蛋与药水'],
      ['quest', '任务卷轴'],
    ]) {
      const b = host.node('button', '', title);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(this.category === key));
      b.onclick = () => {
        this.category = key;
        for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab === b));
        this.renderItems(true);
      };
      tabs.append(b);
    }
    const grid = required(host.root, '.bag-grid');
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', '背包物品，使用方向键选择');
    grid.onkeydown = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const slots = [...grid.querySelectorAll<HTMLButtonElement>('button')];
      const index = slots.indexOf(event.target as HTMLButtonElement);
      if (index < 0) return;
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const targets: Record<string, number> = {
        ArrowLeft: index - 1,
        ArrowRight: index + 1,
        ArrowUp: index - columns,
        ArrowDown: index + columns,
        Home: 0,
        End: slots.length - 1,
      };
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      slots[targets[event.key]]?.click();
    };
  }
  render() {
    this.room?.refresh();
    this.slots.clear();
    this.items = inventoryItems(this.host.user, this.host.content);
    this.host.text('.bag-total', this.items.length + ' 种物品');
    this.renderItems(false);
  }
  private renderItems(resetScroll: boolean) {
    const host = this.host;
    const filtered = this.items.filter(
      (item) =>
        (this.category === 'all' || this.category === item.category) && this.search.matches(item),
    );
    this.search.showResults(host.content ? filtered.length : null);
    const selected = filtered.find((i) => i.key === this.selected) || filtered[0];
    this.selected = selected?.key;
    const grid = required(host.root, '.bag-grid');
    const focused = grid.contains(host.root.activeElement);
    grid.replaceChildren();
    grid.hidden = !filtered.length;
    if (resetScroll) grid.scrollTop = 0;
    for (const item of filtered) {
      const b = this.slot(item, grid);
      b.tabIndex = item === selected ? 0 : -1;
      b.classList.toggle('selected', item === selected);
      b.setAttribute('aria-pressed', String(item === selected));
      grid.append(b);
    }
    if (focused) grid.querySelector<HTMLElement>('.selected')?.focus();
    this.detail(selected);
  }
  private slot(item: InventoryItem, grid: HTMLElement) {
    const existing = this.slots.get(item);
    if (existing) return existing;
    const host = this.host;
    const b = host.node('button', 'bag-slot');
    b.type = 'button';
    b.title = item.name;
    b.dataset.key = item.key;
    b.setAttribute(
      'aria-label',
      `${item.name}，数量 ${item.quantity}${item.equipped ? '，已装备' : ''}`,
    );
    b.append(host.image(item.image), host.node('small', '', item.quantity));
    if (item.equipped) b.append(host.node('i', 'equipped-dot'));
    b.onclick = () => this.select(item, grid);
    this.slots.set(item, b);
    return b;
  }
  /** Selection only repaints the detail: rebuilding the grid would refetch art. */
  private select(item: InventoryItem, grid: HTMLElement) {
    this.selected = item.key;
    for (const slot of grid.querySelectorAll<HTMLElement>('button.bag-slot')) {
      const current = slot.dataset.key === item.key;
      slot.classList.toggle('selected', current);
      slot.setAttribute('aria-pressed', String(current));
      slot.tabIndex = current ? 0 : -1;
      if (current) slot.focus();
    }
    this.detail(item);
  }
  private emptyMessage() {
    if (!this.host.content) return '暂时无法显示背包。';
    if (!this.items.length) return '背包还是空的。';
    if (!this.search.searching) return '这个分类暂时没有物品。';
    return this.category === 'all'
      ? '没找到物品，试试更短的名称。'
      : '当前分类没有匹配物品，试试「全部」。';
  }
  private detail(selected?: InventoryItem) {
    const host = this.host;
    const detail = required(host.root, '.bag-detail');
    detail.replaceChildren();
    if (!selected) {
      detail.append(host.node('p', '', this.emptyMessage()));
      if (!host.content) {
        const retry = host.node('button', 'shop-retry', '重新读取背包');
        retry.type = 'button';
        retry.onclick = () => void host.navigate('bag');
        detail.append(retry);
      }
      return;
    }
    const art = host.node('div', 'detail-art');
    art.append(host.image(selected.image));
    const info = host.node('div');
    info.append(
      host.node('div', 'detail-type', selected.equipped ? '已装备' : '持有物品'),
      host.node('h3', '', selected.name),
      host.node('p', '', selected.notes || '官方暂未提供物品说明'),
      host.node('small', '', `持有数量 · ${selected.quantity}`),
    );
    if (selected.category === 'gear') {
      const reason = host.blocked || (host.busy ? '正在处理，请稍候' : '');
      const button = host.node('button', 'primary', selected.equipped ? '卸下' : '穿戴');
      button.type = 'button';
      button.disabled = !!reason;
      button.onclick = () => this.confirmEquip(selected, selected.key.slice('gear:'.length));
      const actions = host.node('div', 'detail-actions');
      actions.append(button);
      if (this.room) {
        const tryOn = host.node('button', 'wardrobe-try', '试穿');
        tryOn.type = 'button';
        tryOn.onclick = () => this.room?.open(selected.key.slice(5));
        actions.prepend(tryOn);
      }
      info.append(actions);
    }
    detail.append(art, info);
  }
  confirmEquip(item: InventoryItem, gearKey: string) {
    const host = this.host;
    const nextOutfit = host.user && previewBattleGear(host.user, gearKey);
    const preview = nextOutfit ? host.node('figure', 'gear-preview') : undefined;
    if (nextOutfit && preview) {
      const avatar = host.node('div', 'avatar gear-preview-avatar');
      avatar.setAttribute('aria-hidden', 'true');
      buildAvatar(avatar, nextOutfit);
      preview.append(avatar, host.node('figcaption', '', item.equipped ? '卸下预览' : '穿戴预览'));
    }
    const entry = host.content?.gear?.flat?.[gearKey];
    const crossClass =
      !!entry?.klass &&
      entry.klass !== 'special' &&
      !!host.user?.stats?.class &&
      entry.klass !== host.user.stats.class;
    const notes = [
      item.notes,
      host.user?.preferences?.costume ? '这里预览战斗装备，主面板仍显示你的装扮套装。' : '',
      crossClass ? '跨职业装备会有属性惩罚。' : '',
    ]
      .filter(Boolean)
      .join('\n');
    const reason = host.blocked || (host.busy ? '正在处理，请稍候' : '');
    host.dialog(
      item.name,
      notes + (reason ? '\n' + reason : ''),
      reason || (item.equipped ? '确认卸下' : '确认穿戴'),
      async () => {
        await host.onAction('equip', gearKey);
        if (host.view.destroyed) return;
        host.dismiss(true);
        host.view.feedback(`${item.name}${item.equipped ? '已卸下' : '已穿戴'}`, true);
      },
      !!reason,
      preview,
    );
  }
}

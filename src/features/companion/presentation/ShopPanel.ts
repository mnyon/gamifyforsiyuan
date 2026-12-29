import { CatalogSearch } from './CatalogSearch.js';
import { required } from '../../../presentation/elements.js';
import { armoireReward, purchaseBlockReason, shopItems } from '../application/projections.js';
import type { ShopItem } from '../domain/types.js';
import type { AdventureView } from './AdventureView.js';

/**
 * Official Habitica currency art. Gold uses the coin sprite; gems use the
 * official gem sprite, which Habitica also pairs with a ◆ fallback, so the
 * shop never falls back to a bare glyph that could be read as gold.
 */
export const CURRENCY_ART = {
  gold: { image: 'shop_gold', label: '金币', name: '金币', glyph: '◉' },
  gems: { image: 'Pet_Currency_Gem2x', label: '宝石', name: '宝石', glyph: '◆' },
} as const;
/** The traveler's shop. Prices and locks come from the official snapshots. */
export class ShopPanel {
  products: ShopItem[] = [];
  private readonly search: CatalogSearch;
  constructor(private readonly host: AdventureView) {
    this.search = new CatalogSearch(
      required(host.root, '.equipment-shelf'),
      '搜索本店商品',
      () => this.renderProducts(),
      '仅看可购',
    );
  }
  render() {
    const host = this.host,
      list = required(host.root, '.products');
    host.text('.shop-gold .currency-value', Number(host.user?.stats?.gp || 0).toFixed(2));
    if (!host.shops || !host.content) {
      this.products = [];
      this.search.showResults(null);
      list.replaceChildren();
      // An emptied shelf is the symptom a buyer sees after a settled purchase,
      // so the empty state offers the reload instead of only stating a fact.
      if (!host.user) {
        host.text('.shop-state', '进入商店后读取官方商品');
        return;
      }
      host.text('.shop-state', '商品尚未读取到。');
      const retry = host.node('button', 'shop-retry', '重新读取商品');
      retry.type = 'button';
      retry.onclick = () => void host.navigate('shop');
      required(host.root, '.shop-state').append(retry);
      return;
    }
    host.text('.shop-state', '商品与价格来自 Habitica · 宝石商品请在官方商店购买');
    this.products = shopItems(
      host.shops.market,
      host.shops.gear,
      host.shops.seasonal,
      host.content,
      host.user!,
    );
    this.renderProducts();
  }
  private renderProducts() {
    const host = this.host;
    const list = required(host.root, '.products');
    list.replaceChildren();
    const visible = this.products.filter(
      (item) =>
        this.search.matches(item) &&
        (!this.search.filtered || !purchaseBlockReason(item, host.user)),
    );
    this.search.showResults(visible.length);
    if (!visible.length) {
      list.append(
        host.node(
          'p',
          'catalog-empty',
          this.search.filtered
            ? '没有符合条件的商品，关闭「仅看可购」查看其他商品。'
            : '没找到商品，试试更短的名称。',
        ),
      );
    }
    for (const item of visible) {
      const card = host.node('button', 'product');
      card.type = 'button';
      card.dataset.key = item.key;
      card.dataset.currency = item.currency;
      const art = host.node('div', 'product-art');
      art.append(host.image(item.image));
      const info = host.node('div', 'product-info');
      info.append(host.node('b', '', item.name), this.price(item));
      const reason = purchaseBlockReason(item, host.user);
      if (reason) info.append(host.node('span', 'gap', reason));
      card.append(art, info);
      card.onclick = () => this.confirm(item);
      list.append(card);
    }
  }
  // A gem price looks like a gold price at a glance; the official icon plus the
  // currency word keeps the two from being misread in the dialog and the card.
  private currency(item: ShopItem) {
    return item.currency === 'gold' ? CURRENCY_ART.gold : CURRENCY_ART.gems;
  }
  private price(item: ShopItem) {
    const host = this.host,
      currency = this.currency(item),
      price = host.node('small', 'price');
    price.append(
      host.currency(currency.image, currency.name, 'price-art', currency.glyph),
      host.node('b', 'price-value', Number.isFinite(item.price) ? item.price : '—'),
      host.node('span', 'price-unit', currency.label),
    );
    return price;
  }
  confirm(item: ShopItem) {
    const host = this.host,
      currency = this.currency(item);
    const reason =
      purchaseBlockReason(item, host.user) || host.blocked || (host.busy ? '正在处理，请稍候' : '');
    host.dialog(
      item.name,
      `${item.notes}\n价格 ${item.price} ${currency.label}${item.kind === 'potion' ? '，购买后立即使用' : ''}。${reason ? '\n' + reason : ''}`,
      reason || (item.kind === 'armoire' ? '购买并开启' : '确认购买'),
      async () => {
        const result = await host.onAction('buy', item.key);
        if (host.view.destroyed) return;
        host.dismiss(true);
        if (item.kind === 'armoire') host.openChest(armoireReward(result || null, host.content));
        else host.view.feedback(`${item.name}购买成功`, true);
      },
      !!reason,
    );
    // A gem price must read as a gem price in the dialog too, not just
    // "1 宝石" in running text next to a line of gold-priced goods.
    const sheet = required(host.overlay, '.adventure-sheet'),
      notes = required(sheet, 'p'),
      price = host.node('span', 'dialog-price');
    price.append(
      host.node('span', 'dialog-price-label', '价格'),
      host.currency(currency.image, currency.name, 'price-art', currency.glyph),
      host.node('b', 'price-value', Number.isFinite(item.price) ? item.price : '—'),
      host.node('span', 'price-unit', currency.label),
    );
    notes.after(price);
    if (item.currency !== 'gold') {
      const link = host.node('a', 'official-shop-link', '前往 Habitica 官方商店 ↗');
      link.href = 'https://habitica.com/shops/market';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      sheet.append(link);
    }
  }
}

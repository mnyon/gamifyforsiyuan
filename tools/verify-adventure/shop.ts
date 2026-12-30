import assert from 'node:assert/strict';
import type { AdventureFixture } from './fixture.js';
import path from 'node:path';

export async function verifyShopAndChest({
  page,
  shadow,
  root,
  mobile,
  verifyTouchTargets,
  checkFocus,
}: AdventureFixture) {
  await shadow.locator('.shop-entry').click();
  assert.equal(await shadow.locator('.product').count(), 5);
  const shopSearch = shadow.getByRole('searchbox', { name: '搜索本店商品' });
  const available = shadow.getByRole('button', { name: '仅看可购' });
  await shopSearch.fill('药水');
  await verifyTouchTargets(
    '.adventure-shop .catalog-search input, .adventure-shop .catalog-search button',
  );
  assert.equal(await shadow.locator('.product').count(), 1);
  await shadow.getByRole('button', { name: '清空搜索' }).click();
  await checkFocus('.adventure-shop input');
  await shadow.locator('.toast').waitFor({ state: 'hidden' });
  await shadow.locator('.card').screenshot({
    path: path.join(root, mobile ? 'dist/dev/shop-mobile.png' : 'dist/dev/shop-desktop.png'),
  });
  // Each price carries the official currency art plus the currency word, so a
  // gem price can never be mistaken for a gold price at a glance.
  const prices = await page.evaluate(() =>
    [...demo.view.root.querySelectorAll<HTMLElement>('.product')].map((card) => ({
      currency: card.dataset.currency,
      icon: card.querySelector<HTMLImageElement>('.price .price-art')?.getAttribute('src') || '',
      value: card.querySelector('.price .price-value')?.textContent || '',
      unit: card.querySelector('.price .price-unit')?.textContent || '',
    })),
  );
  assert.deepEqual(
    prices.map((p) => [p.currency, p.unit]),
    [
      ['gold', '金币'],
      ['gold', '金币'],
      ['gold', '金币'],
      ['gold', '金币'],
      ['gold', '金币'],
    ],
  );
  for (const price of prices) assert.match(price.icon, /\/shop_gold\.png$/);
  assert.match(prices[0]!.value, /^\d/);
  const gemArt = await page.evaluate(() => {
    const shops = structuredClone(demo.shops);
    const featured = shops.market.featured.items[0]!;
    featured.currency = 'gems';
    featured.value = 3;
    demo.view.update({
      state: demo.state,
      user: demo.user,
      adventure: { content: demo.content, shops },
    });
    const card = demo.view.root.querySelector<HTMLElement>('.product')!;
    const icon = card.querySelector<HTMLImageElement>('.price .price-art');
    return {
      currency: card.dataset.currency,
      icon: icon?.getAttribute('src') || '',
      alt: icon?.getAttribute('alt') || '',
      value: card.querySelector('.price .price-value')?.textContent || '',
      unit: card.querySelector('.price .price-unit')?.textContent || '',
      blocked: card.querySelector('.gap')?.textContent || '',
    };
  });
  await available.click();
  assert.equal(await shadow.locator('.product[data-currency="gems"], .product .gap').count(), 0);
  assert.ok((await shadow.locator('.product').count()) > 0);
  await available.click();
  assert.equal(gemArt.currency, 'gems');
  assert.match(gemArt.icon, /\/Pet_Currency_Gem2x\.png$/);
  assert.equal(gemArt.alt, '宝石');
  assert.equal(gemArt.value, '3');
  assert.equal(gemArt.unit, '宝石');
  assert.match(gemArt.blocked, /官方商店/);
  // The buy dialog repeats the currency art next to the price.
  await shadow.locator('.product').first().click();
  const dialogPrice = await page.evaluate(() =>
    [...demo.view.adventure.overlay.querySelectorAll<HTMLElement>('.dialog-price')].map((p) => ({
      icon: p.querySelector<HTMLImageElement>('.price-art')?.getAttribute('src') || '',
      value: p.querySelector('.price-value')?.textContent || '',
      unit: p.querySelector('.price-unit')?.textContent || '',
      link: !!demo.view.adventure.overlay.querySelector('.official-shop-link'),
    })),
  );
  assert.equal(dialogPrice.length, 1);
  assert.match(dialogPrice[0]!.icon, /\/Pet_Currency_Gem2x\.png$/);
  assert.equal(dialogPrice[0]!.value, '3');
  assert.equal(dialogPrice[0]!.unit, '宝石');
  assert.equal(dialogPrice[0]!.link, true, 'gem dialog links to the official shop');
  await shadow.locator('[data-dismiss]').click();
  // A purchase empties the shop cache; the shelf must refill itself instead of
  // showing a blank panel until the player leaves and returns.
  const afterPurchase = await page.evaluate(async () => {
    const shops = demo.shops;
    const item = shops.market.featured.items[0]!;
    item.currency = 'gold';
    demo.view.update({
      state: demo.state,
      user: demo.user,
      adventure: { content: demo.content, shops },
    });
    demo.view.update({
      state: demo.state,
      user: demo.user,
      adventure: { content: demo.content, shops: null },
    });
    const blank = demo.view.root.querySelectorAll('.product').length;
    const state = demo.view.root.querySelector('.shop-state')?.textContent || '';
    const retry = !!demo.view.root.querySelector('.shop-state .shop-retry');
    demo.view.update({
      state: demo.state,
      user: demo.user,
      adventure: { content: demo.content, shops },
    });
    return { blank, state, retry, restored: demo.view.root.querySelectorAll('.product').length };
  });
  assert.equal(afterPurchase.blank, 0);
  assert.equal(afterPurchase.state, '商品尚未读取到。重新读取商品');
  assert.equal(afterPurchase.retry, true);
  assert.equal(afterPurchase.restored, 5);
  await shadow.locator('.product').filter({ hasText: '治疗药水' }).click();
  await shadow.locator('[data-dismiss]').click();
  assert.equal(await shadow.getByText('可以购买', { exact: true }).count(), 0);
  await shadow.locator('.product').filter({ hasText: '魔法宝箱' }).click();
  await shadow.locator('.adventure-sheet .primary').click();
  await page.waitForFunction(() => !!demo.view.adventure.chest);
  await shadow.locator('.opening .primary').click();
  await page.waitForFunction(() => demo.view.adventure.chest?.revealed);
  assert.equal(await shadow.locator('.opening h3').textContent(), '水晶新月法杖');
  assert.equal(await page.evaluate(() => demo.actions()), 6);
  await shadow.locator('.opening [data-dismiss]').click();
  for (const result of [
    { type: 'food', dropKey: 'Meat', dropText: '肉' },
    { type: 'experience', value: 27 },
  ]) {
    await page.evaluate((drop) => {
      demo.view.adventure.openChest(
        drop.type === 'food'
          ? { name: '肉', notes: '', image: 'Pet_Food_Meat', type: 'food' }
          : { name: '经验 +27', notes: '', type: 'experience' },
      );
      demo.view.adventure.revealChest();
    }, result);
    await shadow.locator('.opening [data-dismiss]').click();
  }
}

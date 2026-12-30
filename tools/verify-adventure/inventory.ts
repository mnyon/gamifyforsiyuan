import assert from 'node:assert/strict';
import type { AdventureFixture } from './fixture.js';
import path from 'node:path';
import { verifyWardrobe } from '../verify-wardrobe.js';

export async function verifyInventory({
  page,
  shadow,
  root,
  mobile,
  verifyTouchTargets,
  checkFocus,
}: AdventureFixture) {
  const pending = await page.evaluate(async () => {
    const { view, state, user, content, shops } = demo;
    const panel = view.adventure;
    const load = panel.onLoad;
    view.update({ state, user, adventure: { shops } });
    let fail!: (error: Error) => void;
    panel.onLoad = () =>
      new Promise<void>((_, reject) => {
        fail = reject;
      });
    const previous = panel.navigate('bag');
    const retry = view.root.querySelector<HTMLElement>('.bag-detail .shop-retry')!;
    const hidden = retry.getClientRects().length === 0;
    await panel.navigate('home');
    fail(new Error('过期请求'));
    await previous;
    const stale = view.root.querySelector('.adventure-status')!.textContent;
    panel.onLoad = async () => {
      throw new Error('读取失败');
    };
    await panel.navigate('bag');
    panel.onLoad = async () => {
      view.update({ state, user, adventure: { content, shops } });
      panel.onLoad = load;
    };
    return { hidden, stale };
  });
  assert.deepEqual(pending, { hidden: true, stale: '' });
  await shadow.getByRole('button', { name: '重新读取背包' }).click();
  await verifyTouchTargets('.adventure-bag .back, .bag-tabs button');
  const bagSearch = shadow.getByRole('searchbox', { name: '搜索背包物品' });
  const selectedSlot = shadow.locator('.bag-slot[aria-pressed="true"]');
  await bagSearch.evaluate((el) => {
    (el as HTMLInputElement).value = 'niu';
    el.dispatchEvent(new InputEvent('input', { isComposing: true }));
  });
  assert.equal(await shadow.locator('button.bag-slot').count(), 10);
  await bagSearch.fill('  ＭＩＬＫ  ');
  assert.equal(await shadow.locator('.bag-detail h3').textContent(), '牛奶');
  await verifyTouchTargets('.adventure-bag .catalog-search input, .adventure-bag .catalog-clear');
  await bagSearch.fill('不存在');
  assert.equal(await shadow.locator('.bag-grid').isVisible(), false);
  assert.match(await shadow.locator('.bag-detail').innerText(), /没找到/);
  await bagSearch.press('Escape');
  assert.equal(await bagSearch.inputValue(), '');
  await bagSearch.evaluate((el) =>
    el.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        isComposing: true,
        bubbles: true,
        composed: true,
      }),
    ),
  );
  assert.equal(await bagSearch.isVisible(), true);
  await bagSearch.press('Escape');
  await checkFocus('.bag-entry');
  await shadow.locator('.bag-entry').click();
  await selectedSlot.press('Home');
  await selectedSlot.press('ArrowDown');
  const slots = shadow.locator('button.bag-slot');
  assert.equal(
    await selectedSlot.getAttribute('data-key'),
    await slots.nth(4).getAttribute('data-key'),
  );
  await selectedSlot.press('ArrowRight');
  assert.equal(
    await selectedSlot.getAttribute('data-key'),
    await slots.nth(5).getAttribute('data-key'),
  );
  await checkFocus('.bag-slot.selected');
  await selectedSlot.press('Home');
  await shadow.locator('.toast').waitFor({ state: 'hidden' });
  await shadow.locator('.card').screenshot({
    path: path.join(root, mobile ? 'dist/dev/bag-mobile.png' : 'dist/dev/bag-desktop.png'),
  });
  assert.equal(await shadow.locator('.bag-slot[aria-label]').count(), 10);
  await shadow.getByRole('button', { name: '食物', exact: true }).click();
  assert.equal(await shadow.locator('.bag-slot[aria-label]').count(), 3);
  await shadow.locator('.bag-slot[aria-label]').last().click();
  assert.ok(await shadow.locator('.bag-detail h3').textContent());
  await shadow.getByRole('button', { name: '全部', exact: true }).click();
  assert.equal(
    await shadow
      .locator('.bag-tabs button')
      .first()
      .evaluate((el) => getComputedStyle(el).fontSize),
    '11px',
  );
  // Equip loop: unequip a worn item, the avatar must follow, then wear it again.
  await shadow.getByRole('button', { name: '装备', exact: true }).click();
  const wornCount = await shadow.locator('.bag-slot[aria-label*="已装备"]').count();
  const layerCount = () =>
    page.evaluate(() => demo.view.root.querySelectorAll('.avatar img').length);
  const layersBefore = await layerCount();
  await shadow.locator('.bag-slot[aria-label*="已装备"]').first().click();
  await shadow.locator('.bag-detail .primary').click();
  const preview = shadow.locator('.gear-preview');
  assert.equal(await preview.locator('figcaption').textContent(), '卸下预览');
  assert.equal((await preview.locator('.character-layer').count()) > 0, true);
  assert.equal(await page.evaluate(() => demo.actions()), 1);
  await shadow.getByRole('dialog').getByRole('button', { name: '返回' }).click();
  assert.equal(await layerCount(), layersBefore);
  assert.equal(await shadow.locator('.bag-slot[aria-label*="已装备"]').count(), wornCount);
  await shadow.locator('.bag-detail .primary').click();
  await shadow.locator('.adventure-sheet .primary').click();
  await page.waitForFunction(() => demo.view.adventure.overlay.hidden);
  assert.equal(await shadow.locator('.bag-slot[aria-label*="已装备"]').count(), wornCount - 1);
  assert.equal(await layerCount(), layersBefore - 1);
  await shadow.locator('.bag-detail .primary').click();
  assert.equal(await preview.locator('figcaption').textContent(), '穿戴预览');
  await page.screenshot({ path: path.join(root, 'dist/dev/gear-preview.png') });
  await shadow.locator('.adventure-sheet .primary').click();
  await page.waitForFunction(() => demo.view.adventure.overlay.hidden);
  assert.equal(await shadow.locator('.bag-slot[aria-label*="已装备"]').count(), wornCount);
  assert.equal(await layerCount(), layersBefore);
  await checkFocus('.bag-slot.selected');
  assert.equal(await page.evaluate(() => demo.actions()), 3);
  await shadow.getByRole('button', { name: '全部', exact: true }).click();
  await verifyWardrobe(page, shadow, root, mobile);
  await shadow.locator('.adventure-bag .back').click();
}

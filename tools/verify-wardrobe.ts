import assert from 'node:assert/strict';
import path from 'node:path';
import type { Locator, Page } from 'playwright-core';

export async function verifyWardrobe(page: Page, shadow: Locator, root: string, mobile: boolean) {
  const room = shadow.locator('.wardrobe');
  const entry = shadow.locator('.wardrobe-entry');
  const actions = () => page.evaluate(() => demo.actions());
  const initial = await actions();
  await shadow.locator('.toast').waitFor({ state: 'hidden' });
  await entry.click();
  const piece = room.locator('.outfit-piece');
  assert.equal(await piece.count(), 4);
  await piece.nth(0).click();
  await piece.nth(1).click();
  assert.equal(await room.locator('.outfit-grid [aria-pressed=true]').count(), 2);
  const apply = room.getByRole('button', { name: '应用 2 项更改' });
  assert.ok(await apply.isEnabled());
  assert.equal(await room.locator('.gear-preview').count(), 2);
  assert.ok(await room.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await room.screenshot({
    path: path.join(root, 'dist/dev/wardrobe-' + (mobile ? 'mobile' : 'desktop') + '.png'),
  });
  await room.locator('summary').click();
  await room.getByLabel('搭配名称').fill('林间漫游');
  await room.getByRole('button', { name: '保存' }).click();
  await room.getByRole('button', { name: '恢复原样' }).click();
  assert.ok(await room.locator('.primary').isDisabled());
  await room.getByRole('button', { name: '林间漫游' }).click();
  await apply.click();
  await shadow.locator('.adventure-sheet [data-dismiss]').click();
  assert.equal(await actions(), initial);
  await room.getByRole('button', { name: '外观装扮' }).click();
  assert.equal(await room.getByText('林间漫游').count(), 0);
  await piece.nth(0).click();
  await piece.nth(1).click();
  assert.match(await room.locator('.outfit-stats').innerText(), /不影响战斗属性/);
  await room.getByRole('button', { name: '战斗装备' }).click();
  assert.equal(await room.locator('.outfit-grid [aria-pressed=true]').count(), 2);
  await room.getByRole('button', { name: '外观装扮' }).click();
  await apply.click();
  assert.equal(await actions(), initial);
  await shadow.locator('.adventure-sheet .primary').click();
  await room.locator('[role=status]').filter({ hasText: '已核实 2 项更改' }).waitFor();
  assert.equal(await actions(), initial + 2);
  assert.equal(await page.evaluate(() => Object.keys(demo.user.items.gear.equipped).length), 4);
  await room.locator('.wardrobe-close').click();
  await shadow.locator('.toast').waitFor({ state: 'hidden' });
  await entry.click();
  await room.locator('summary').click();
  await room.getByRole('button', { name: '林间漫游' }).click();
  assert.ok(await apply.isEnabled());
  await room.getByRole('button', { name: '移除' }).click();
  await shadow.locator('.adventure-sheet .primary').click();
  await shadow.locator('.adventure-overlay').waitFor({ state: 'hidden' });
  assert.equal(await room.getByText('林间漫游').count(), 0);
  await room.locator('.wardrobe-close').click();
  assert.ok(await entry.evaluate((el) => el.matches(':focus')));
}

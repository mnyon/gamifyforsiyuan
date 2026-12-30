import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { openHabiticaPanel } from './verify-reading-cafe/fixture.js';

/** Uses the map harness's fictional session and never opens the official link. */
export async function verifyConnectionOnboarding(page: Page): Promise<void> {
  const settings = page.locator('.settings');
  const toolbar = page.getByRole('button', { name: '连接设置' });
  const character = page.getByRole('button', { name: 'Habitica 角色' });
  const cafe = page.getByRole('button', { name: '去咖啡屋' });
  const lamp = page.locator('.story-lamp');
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  const host = page.locator('#gamify-for-siyuan-view');
  const visitCafe = async () => {
    const bounds = await cafe.boundingBox();
    assert.ok(bounds && bounds.height >= 44, 'The mobile café entry has a full tap target');
    await cafe.tap();
    await room.waitFor();
    assert.equal(await page.locator('.card').isVisible(), false);
    await room.getByRole('button', { name: '出门' }).tap();
    await room.waitFor({ state: 'hidden' });
    assert.equal(await cafe.isVisible(), false);
    assert.equal(await lamp.boundingBox(), null);
  };
  await page.setViewportSize({ width: 360, height: 720 });
  await host.evaluate((element) => element.classList.add('mobile'));
  assert.equal(await lamp.boundingBox(), null);
  await visitCafe();

  await openHabiticaPanel(page);
  await character.click();
  const guide = settings.getByRole('link', { name: '打开 Habitica API 设置' });
  assert.equal(await guide.getAttribute('href'), 'https://habitica.com/user/settings/api');

  const help = settings.locator('.connection-help summary');
  const tip = settings.getByText('在打开的页面复制 User ID 和 API Token，再回到这里粘贴。');
  assert.equal(await tip.isVisible(), false);
  await help.press('Enter');
  assert.equal(await tip.isVisible(), true);
  await help.press('Escape');
  assert.equal(await tip.isVisible(), false);
  assert.equal(await settings.isVisible(), true);

  await toolbar.click();
  assert.equal(await settings.isVisible(), false);
  await toolbar.click();
  const userId = settings.getByLabel('User ID');
  const token = settings.getByLabel('API Token');
  const submit = settings.getByRole('button', { name: '连接并保存' });
  await userId.fill('fictional-user-id');
  await token.fill('fictional-api-token');
  await submit.click();
  assert.equal(await settings.locator('[aria-invalid=true]').count(), 2);
  assert.equal(await userId.evaluate((el) => el.matches(':focus')), true);
  assert.equal(
    await settings.innerText().then((text) => text.includes('fictional-api-token')),
    false,
  );
  assert.equal(await token.getAttribute('type'), 'password');
  assert.equal(await settings.getByLabel('随思源同步连接信息').isChecked(), false);
  await userId.fill('11111111-1111-4111-8111-111111111111');
  await submit.click();
  assert.equal(await settings.locator('[aria-invalid=true]').count(), 1);
  assert.equal(await token.evaluate((el) => el.matches(':focus')), true);
  await token.fill('22222222-2222-4222-8222-222222222222');
  assert.equal(await settings.locator('[aria-invalid=true]').count(), 0);
  const status = settings.getByRole('status');
  for (const message of ['User ID 或 API Token 不正确', '暂时无法连接 Habitica，请稍后重试']) {
    await submit.click();
    await status.filter({ hasText: message }).waitFor();
    assert.equal(await userId.inputValue(), '11111111-1111-4111-8111-111111111111');
    assert.equal(await token.inputValue(), '22222222-2222-4222-8222-222222222222');
  }

  // A tap toggles the disclosure without relying on hover.
  await help.tap();
  assert.equal(await tip.isVisible(), true);
  await help.tap();
  assert.equal(await tip.isVisible(), false);

  await submit.click();
  await status.filter({ hasText: '已连接到 Habitica 角色「演示旅人」' }).waitFor();
  assert.equal(await settings.isVisible(), true);
  assert.equal(await cafe.isVisible(), false);
  await toolbar.click();
  await page.getByRole('heading', { name: '演示旅人' }).waitFor();
  assert.equal(await character.isVisible(), false);
  assert.equal(await page.getByRole('button', { name: '展开世界地图' }).isVisible(), true);
  await visitCafe();

  await page.setViewportSize({ width: 1280, height: 1000 });
  await host.evaluate((element) => element.classList.remove('mobile'));
  assert.equal(await lamp.isVisible(), false);
  await openHabiticaPanel(page);
  await cafe.click();
  await room.waitFor();
  await room.getByRole('button', { name: '出门' }).click();
  await room.waitFor({ state: 'hidden' });
  await openHabiticaPanel(page);
}

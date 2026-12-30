import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { activateTemporarilyHidden } from './verify-temporary-ui.js';

/** Save both editions through the map UI, then load them in the comparison dialog. */
export async function verifyMapEvolution(
  page: Page,
  updateAtlas: () => void,
  title: string,
  directory: string,
): Promise<void> {
  const panel = page.locator('.map-panel');
  const dialog = panel.getByRole('dialog', { name: '版本对照' });
  const open = panel.locator('[data-compare-world]');
  const more = panel.locator('.map-actions');
  const openComparison = async () => {
    assert.equal(await more.isVisible(), false);
    assert.equal(await open.isVisible(), false);
    await activateTemporarilyHidden(open);
  };
  const save = async () => {
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: '保存当前快照' }).click();
    const snapshot = await download;
    assert.match(snapshot.suggestedFilename(), /\.snapshot\.json$/);
    return snapshot.path();
  };
  await openComparison();
  const oldFile = await save();
  await dialog.getByRole('button', { name: '返回地图' }).click();
  assert.equal(await more.isVisible(), false);
  updateAtlas();
  await openComparison();
  await dialog.getByRole('button', { name: '更新当前地图' }).click();
  await dialog.getByRole('status').filter({ hasText: '地图已更新，可以保存新版' }).waitFor();

  const stage = panel.locator('.map-stage');
  const location = () => stage.locator('svg').first().getAttribute('viewBox');
  const frame = await location();
  const writes = await page.evaluate(() => ({ ...Reflect.get(window, '__mapWrites') }));
  const newFile = await save();
  const older = dialog.getByLabel('旧版快照');
  const newer = dialog.getByLabel('新版快照');
  const compare = dialog.getByRole('button', { name: '对照地图' });
  await older.setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  });
  await newer.setInputFiles(newFile);
  await compare.click();
  await dialog.getByRole('status').filter({ hasText: '旧版快照格式不正确' }).waitFor();
  await older.setInputFiles(oldFile);
  await compare.click();
  await dialog
    .getByRole('status')
    .filter({ hasText: /发现 \d+ 项地图变化/ })
    .waitFor();
  const changes = dialog.getByRole('region', { name: '变化清单' });
  assert.match(await changes.innerText(), new RegExp('新增\\s*' + title));
  assert.match(await changes.innerText(), /道路（\d+）/);
  const img = dialog.getByRole('img');
  const readSvg = () =>
    img.evaluate(async (element: HTMLImageElement) => (await fetch(element.src)).text());
  await img.evaluate((element: HTMLImageElement) => element.decode());
  const overlay = await readSvg();
  assert.match(overlay, /map-evolution-imprint/);
  assert.match(overlay, /map-evolution-place/);
  assert.match(overlay, /map-evolution-road/);
  await dialog.screenshot({ path: path.join(directory, 'map-evolution.png') });
  await dialog.getByRole('checkbox', { name: '显示旧版淡墨' }).uncheck();
  assert.match(await readSvg(), /\.map-evolution-imprint\{display:none\}/);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await panel.isVisible(), true);
  assert.equal(await location(), frame);
  assert.deepEqual(await page.evaluate(() => ({ ...Reflect.get(window, '__mapWrites') })), writes);
}

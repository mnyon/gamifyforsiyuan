import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page } from 'playwright-core';

/** Verify exploration after a fresh open and after reopening from persistent map cache. */
export async function verifyMapRegions(
  page: Page,
  regionId: string,
  directory: string,
): Promise<void> {
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  const selector = panel.getByRole('combobox', { name: '探索区域' });
  const mount = async (key: string): Promise<void> => {
    await page.evaluate((key) => Reflect.get(window, '__remountMapView')(key), key);
    await page.locator('.map-toggle').click();
    await selector.waitFor();
  };
  await mount('verify-regional-world');
  await panel.locator('.map-status').filter({ hasText: '已生成' }).waitFor();
  const originalCity = stage.locator('.map-hit:not(.map-site) > circle').first();
  const coordinates = await originalCity.evaluate((node) => [
    node.getAttribute('cx'),
    node.getAttribute('cy'),
  ]);
  await panel.screenshot({ path: path.join(directory, 'regional-overview.png') });
  assert.equal(await stage.locator('.map-regional-town').count(), 0);

  await selector.selectOption(regionId);
  await stage.locator('.map-regional-town').first().waitFor();
  assert.equal(await stage.getAttribute('data-map-scope'), 'region');
  const sameCity = stage.locator('.map-hit:not(.map-site, .map-regional-town) > circle').first();
  assert.deepEqual(
    await sameCity.evaluate((node) => [node.getAttribute('cx'), node.getAttribute('cy')]),
    coordinates,
  );
  assert.ok(await stage.locator('.map-regional-site').first().isVisible());
  assert.ok(await stage.locator('.map-regional-road').first().isVisible());
  await panel.getByText('区域笔记', { exact: true }).click();
  assert.ok(await panel.locator('.map-regional-notes li span').getByText('港口 1').count());
  await panel.screenshot({ path: path.join(directory, 'regional-detail.png') });
  const localTown = stage.locator('.map-regional-town').first();
  const title = await localTown.getAttribute('data-title');
  const id = await localTown.getAttribute('data-page-id');
  assert.ok(title && id);
  const before = await page.evaluate(() => Reflect.get(window, '__mapOpenedNotes').length);
  await localTown.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    ({ before, id }) => {
      const opened = Reflect.get(window, '__mapOpenedNotes');
      return opened.length === before + 1 && opened.at(-1) === id;
    },
    { before, id },
  );
  await panel.getByRole('button', { name: '大陆总览', exact: true }).click();
  assert.equal(await stage.locator('.map-regional-town').count(), 0);
  assert.equal(await stage.getAttribute('data-map-scope'), null);

  await mount('verify-regional-world-from-cache');
  await panel.locator('.map-status').filter({ hasText: '已从缓存加载' }).waitFor();
  const writes = await page.evaluate(() => ({ ...Reflect.get(window, '__mapWrites') }));
  await selector.selectOption(regionId);
  await stage.locator('.map-regional-town').first().waitFor();
  assert.deepEqual(await page.evaluate(() => Reflect.get(window, '__mapWrites')), writes);
}

import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { activateTemporarilyHidden } from './verify-temporary-ui.js';

/** Verify exploration after a fresh open and after reopening from persistent map cache. */
export async function verifyMapRegions(
  page: Page,
  regionId: string,
  directory: string,
): Promise<void> {
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  const selector = panel.locator('[data-region-index]');
  const mount = async (key: string): Promise<void> => {
    await page.evaluate((key) => Reflect.get(window, '__remountMapView')(key), key);
    await page.locator('.map-toggle').click();
    await stage.waitFor({ state: 'visible' });
  };
  await mount('verify-regional-world');
  await panel.locator('.map-status').filter({ hasText: '已生成' }).waitFor();
  assert.equal(await selector.isVisible(), false);
  const originalCity = stage.locator('.map-hit:not(.map-site) > circle').first();
  const coordinates = await originalCity.evaluate((node) => [
    node.getAttribute('cx'),
    node.getAttribute('cy'),
  ]);
  await panel.screenshot({ path: path.join(directory, 'regional-overview.png') });
  assert.equal(await stage.locator('.map-regional-town').count(), 0);

  await activateTemporarilyHidden(selector);
  const query = panel.getByRole('searchbox', { name: '搜索区域名称' });
  await query.fill('不存在的区域');
  assert.equal(await panel.locator('.region-options button').count(), 0);
  await query.press('Escape');
  assert.equal(await query.inputValue(), '');
  await query.fill('ｂＯＯＫ 1');
  assert.equal(await panel.locator('.region-options button').count(), 1);
  await query.press('ArrowDown');
  assert.ok(await panel.locator('.region-options button').evaluate((el) => el.matches(':focus')));
  await panel
    .locator('.region-index')
    .screenshot({ path: path.join(directory, 'region-index.png') });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.equal(await panel.locator('.region-index').isVisible(), false);
  assert.equal(await selector.isVisible(), false);
  await verifyZoomDiscovery(page, regionId, path.join(directory, 'regional-scroll.png'));

  await panel.getByRole('button', { name: '放大地图' }).click();
  const previousView = await stage.locator('.map-canvas > svg').getAttribute('viewBox');
  await stage.locator(`[data-map-action="${regionId}"]`).press('Enter');
  await stage.locator('.map-regional-town').first().waitFor();
  assert.equal(await stage.getAttribute('data-map-scope'), 'region');
  const sameCity = stage.locator('.map-hit:not(.map-site, .map-regional-town) > circle').first();
  assert.deepEqual(
    await sameCity.evaluate((node) => [node.getAttribute('cx'), node.getAttribute('cy')]),
    coordinates,
  );
  assert.ok(await stage.locator('.map-regional-site').first().isVisible());
  assert.ok(await stage.locator('.map-regional-road').first().isVisible());
  const directoryMarker = stage.locator('[data-map-directory]').first();
  await directoryMarker.press('Enter');
  const directoryPanel = panel.locator('.map-directory-panel');
  assert.ok(await directoryPanel.getByRole('button', { name: '上一级目录' }).isVisible());
  await directoryPanel.getByRole('button', { name: /^港口 1 ·/ }).click();
  assert.match((await directoryPanel.locator('h4').textContent()) ?? '', /港口 1$/);
  const directoryNote = directoryPanel.getByRole('button', { name: /^▤/ }).first();
  const priorDirectoryOpens = await page.evaluate(
    () => Reflect.get(window, '__mapOpenedNotes').length,
  );
  await directoryNote.click();
  await page.waitForFunction(
    (count) => Reflect.get(window, '__mapOpenedNotes').length === count + 1,
    priorDirectoryOpens,
  );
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
  await panel.getByRole('button', { name: '返回大陆总览', exact: true }).click();
  assert.equal(await stage.locator('.map-regional-town').count(), 0);
  assert.equal(await stage.getAttribute('data-map-scope'), null);
  assert.equal(await stage.locator('.map-canvas > svg').getAttribute('viewBox'), previousView);

  await mount('verify-regional-world-from-cache');
  await panel.locator('.map-status').filter({ hasText: '已从缓存加载' }).waitFor();
  const writes = await page.evaluate(() => ({ ...Reflect.get(window, '__mapWrites') }));
  const regionEntrance = stage.locator(`[data-map-action="${regionId}"]`);
  await regionEntrance.tap();
  await stage.locator('.map-regional-town').first().waitFor();
  assert.deepEqual(await page.evaluate(() => Reflect.get(window, '__mapWrites')), writes);
}

/** The world discloses local notes at the pointer without entering a region mode. */
export async function verifyZoomDiscovery(page: Page, regionId: string, screenshot: string) {
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  const svg = stage.locator('.map-canvas > svg');
  const selector = panel.locator('[data-region-index]');
  const entrance = stage.locator(`[data-map-action="${regionId}"]`);
  assert.ok(await entrance.isVisible());
  const box = await entrance.boundingBox();
  assert.ok(box);
  const zoomedView = await stage.evaluate(
    (element, { x, y }) => {
      for (let step = 0; step < 6; step++) {
        element.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: -120 }));
      }
      return element.querySelector('.map-canvas > svg')?.getAttribute('viewBox');
    },
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );
  const town = stage.locator('.map-regional-town').first();
  await town.waitFor();
  assert.equal(await selector.isVisible(), false);
  assert.equal(await panel.locator('.map-region-navigation').isVisible(), false);
  assert.equal(await svg.getAttribute('viewBox'), zoomedView);
  assert.equal(
    await panel.getByRole('button', { name: '返回大陆总览', exact: true }).isVisible(),
    false,
  );
  const target = await stage.evaluate((element) => {
    const root = element.getRootNode() as ShadowRoot;
    for (const hit of element.querySelectorAll('.map-regional-town[data-page-id]')) {
      const circle = hit.querySelector('circle');
      const matrix = circle?.getScreenCTM();
      if (!circle || !matrix) continue;
      const { x, y } = new DOMPoint(
        circle.cx.baseVal.value,
        circle.cy.baseVal.value,
      ).matrixTransform(matrix);
      if (root.elementFromPoint(x, y)?.closest('[data-page-id]') === hit)
        return { x, y, id: hit.getAttribute('data-page-id') };
    }
  });
  assert.ok(target, 'A revealed note is clickable inside the sidebar');
  const before = await page.evaluate(() => Reflect.get(window, '__mapOpenedNotes').length);
  await page.mouse.click(target.x, target.y);
  await page.waitForFunction(
    ({ before, id }) => {
      const opened = Reflect.get(window, '__mapOpenedNotes');
      return opened.length === before + 1 && opened.at(-1) === id;
    },
    { before, id: target.id },
  );
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await panel.screenshot({ path: screenshot });
  for (let step = 0; step < 6; step++) await page.mouse.wheel(0, 120);
  await town.waitFor({ state: 'detached' });
  await entrance.waitFor();
  await stage.press('0');
}

import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';

interface MapWindow {
  __remountMapView(workspace: string): void;
}

function remount(page: Page, workspace: string): Promise<void> {
  return page.evaluate((key) => (window as unknown as MapWindow).__remountMapView(key), workspace);
}

export async function verifyEmptyLibrary(page: Page): Promise<void> {
  await remount(page, 'verify-empty-library');
  await page.getByRole('button', { name: '展开旅人地图册' }).click();

  const panel = page.locator('.map-panel');
  await panel.getByText('没有采集到笔记，无法生成地图。').waitFor();
  assert.equal(await panel.locator('.map-canvas > svg').count(), 0);
  await panel.locator('[data-close]').click();
}

export async function verifySingleNoteLibrary(page: Page, noteId: string): Promise<void> {
  await remount(page, 'verify-single-note-library');
  await page.getByRole('button', { name: '展开旅人地图册' }).click();

  const panel = page.locator('.map-panel');
  await panel
    .locator('.map-status')
    .filter({ hasText: /(?:已生成|已从缓存加载) · 1 篇笔记/ })
    .waitFor();
  const settlement = panel.locator('.map-hit[data-page-id]:not(.map-site)');
  assert.equal(await settlement.count(), 1);
  assert.equal(await settlement.getAttribute('data-page-id'), noteId);
  await panel.locator('[data-close]').click();
}

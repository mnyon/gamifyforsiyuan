import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';

interface StoryMapWindow {
  __remountMapView(workspace: string): void;
  __mapOpenedNotes: string[];
}

function remount(page: Page, workspace: string) {
  return page.evaluate(
    (key) => (window as unknown as StoryMapWindow).__remountMapView(key),
    workspace,
  );
}

export async function verifyEmptyLibrary(page: Page): Promise<void> {
  const workspace = 'verify-empty-library';
  await remount(page, workspace);
  const cafe = page.getByRole('button', { name: '去咖啡屋' });
  const map = page.getByRole('button', { name: '展开旅人地图册' });
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  const leave = room.getByRole('button', { name: '出门' });
  const regular = room.getByRole('button', { name: '和窗边的常客交谈' });
  await cafe.click();
  await room.getByRole('button', { name: '和旅伴交谈' }).click();
  await room.getByText('等你有一页想接着读', { exact: false }).waitFor();
  assert.equal(await room.getByRole('button', { name: '打开起点笔记' }).count(), 0);
  await regular.click();
  await room.getByRole('button', { name: '再坐一会儿' }).click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '那就再等一盏灯' }).click();
  await room.getByText('嗯。下次你来，这个位子也留给你。').waitFor();
  await leave.click();

  await map.click();
  const panel = page.locator('.map-panel');
  await panel.getByText('没有采集到笔记，无法生成地图。').waitFor();
  assert.equal(await panel.locator('.map-story-marker').count(), 0);

  await remount(page, workspace);
  await cafe.click();
  await room.locator('.story-prop[src$="story-second-cup.png"]').waitFor();
  await regular.click();
  await room.getByText('还是坐这儿吗？').waitFor();
  await leave.click();
}

export async function verifySingleNoteLibrary(
  page: Page,
  note: { id: string; title: string },
): Promise<void> {
  const workspace = 'verify-single-note-library';
  await remount(page, workspace);
  const cafe = page.getByRole('button', { name: '去咖啡屋' });
  const map = page.getByRole('button', { name: '展开旅人地图册' });
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  const partner = room.getByRole('button', { name: '和旅伴交谈' });
  const leave = room.getByRole('button', { name: '出门' });
  await cafe.click();
  await partner.click();
  await room.getByText('就到旅人地图册找我的头像', { exact: false }).waitFor();
  await leave.click();
  await map.click();

  const panel = page.locator('.map-panel');
  await panel
    .locator('.map-status')
    .filter({ hasText: /(?:已生成|已从缓存加载) · 1 篇笔记/ })
    .waitFor();
  const marker = panel.locator('[data-story-visitor="trail-partner"]');
  await marker.getByRole('button', { name: '查看旅伴' }).click();
  assert.equal(await marker.getAttribute('data-anchor-page-id'), note.id);
  assert.equal(await panel.locator('.map-story-marker').count(), 1);
  await panel.getByText(`我走到「${note.title}」`, { exact: false }).waitFor();
  const picker = panel.getByRole('combobox', { name: '选一篇起点笔记' });
  assert.equal(await picker.inputValue(), note.id);
  assert.equal(await picker.locator('option').count(), 1);
  await panel.getByRole('button', { name: '就从这页开始' }).click();
  await panel.getByText('好，我记住这条路了。', { exact: false }).waitFor();
  await panel.getByRole('button', { name: '返回', exact: true }).click();

  await cafe.click();
  await partner.click();
  await room.getByRole('button', { name: '打开起点笔记' }).click();
  await room.waitFor({ state: 'hidden' });
  await page.waitForFunction(
    (id) => (window as unknown as StoryMapWindow).__mapOpenedNotes.at(-1) === id,
    note.id,
  );

  await cafe.click();
  await partner.click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '我删好了' }).click();
  await room.getByText('那页清出来一块地方。', { exact: false }).waitFor();
  await leave.click();

  await remount(page, workspace);
  await cafe.click();
  await partner.click();
  await room.getByText('上次那一页，我还记得。', { exact: false }).waitFor();
  await leave.click();
  await map.click();
  await marker.getByRole('button', { name: '查看旅伴 · 新约定' }).waitFor();
  assert.equal(await marker.getAttribute('data-anchor-page-id'), note.id);
  const revisit = panel.getByRole('button', { name: `重访「${note.title}」的旧约定` });
  await revisit.tap();
  await panel.getByText(`又走到「${note.title}」了。`, { exact: false }).waitFor();
  await panel.getByRole('button', { name: '返回', exact: true }).click();
}

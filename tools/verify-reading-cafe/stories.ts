import assert from 'node:assert/strict';
import path from 'node:path';
import { type CafeFixture, openHabiticaPanel } from './fixture.js';
import { activateTemporarilyHidden } from '../verify-temporary-ui.js';

export async function verifyStoryCorrection({
  page,
  previewDirectory,
  room,
  remount,
}: CafeFixture): Promise<void> {
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem(
      'verify-cafe-story:cafe-journal',
      JSON.stringify({
        version: 1,
        visits: [
          {
            id: 'old',
            startedAt: now - 86400000,
            entries: [{ id: 'e', kind: 'action', text: '下雨了。' }],
          },
        ],
      }),
    );
    const a = {
      at: now - 3600000,
      notebooks: 2,
      pages: 40,
      links: 5,
      oldest: null,
      newest: null,
      bridges: 1,
    };
    localStorage.setItem(
      'preview:world-history:v1',
      JSON.stringify({
        version: 1,
        paused: false,
        entries: [a, { ...a, at: now - 50, links: 7, bridges: 3 }],
      }),
    );
  });
  await remount('verify-cafe-story');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText(/两岸的灯/).waitFor();
  await room.locator('.cafe-bookmark summary').click();
  await room.getByText(/净增 2 条/).waitFor();
  await room.screenshot({ path: path.join(previewDirectory, 'cafe-thread.png') });
  await room.getByRole('button', { name: '这次联想不合适' }).click();
  await room.getByText('她把这张纸收了起来。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();
}

export async function verifyStoryPackAndKeepsake({
  page,
  previewDirectory,
  room,
  remount,
}: CafeFixture): Promise<void> {
  await openHabiticaPanel(page);
  await page.getByRole('button', { name: '连接设置' }).click();
  const shelf = page.locator('.pack-shelf');
  await shelf.locator('summary').click();
  const addPack = async (value: unknown) =>
    shelf.locator('input').setInputFiles({
      name: 'pack.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(value)),
    });
  await addPack({ version: 2 });
  await shelf.getByText(/格式不兼容/).waitFor();
  await addPack({
    kind: 'vast-soul',
    version: 1,
    name: '虚构故事',
    beats: [{ theme: 'threads', action: '她摊开地图。', words: '两座桥之间有一条河。' }],
  });
  await shelf.getByRole('button', { name: '启用' }).click();
  await shelf.getByRole('button', { name: '停用' }).waitFor();
  await shelf.locator('section summary').click();
  await shelf.screenshot({ path: path.join(previewDirectory, 'story-pack.png') });
  await page.getByRole('button', { name: '连接设置' }).click();
  await page.evaluate(() =>
    localStorage.setItem(
      'verify-pack:cafe-journal',
      JSON.stringify({
        version: 1,
        visits: [
          {
            id: 'previous',
            startedAt: Date.now() - 86400000,
            entries: [{ kind: 'action', id: 'previous-entry', text: '落雨。' }],
          },
        ],
      }),
    ),
  );
  await remount('verify-pack');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('两座桥之间有一条河。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();
  await openHabiticaPanel(page);
  await page.getByRole('button', { name: '连接设置' }).click();
  await shelf.locator('summary').first().click();
  await shelf.getByRole('button', { name: '停用' }).click();
  await shelf.getByRole('button', { name: '移除' }).click();
  await shelf.getByRole('button', { name: '确认移除' }).click();
  await shelf.getByText('尚未导入作品。').waitFor();
  await page.getByRole('button', { name: '连接设置' }).click();
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const book = room.locator('.window-book');
  const keepsake = room.locator('.cafe-keepsakes button[aria-label="翻看绿线轴的手记"]');
  assert.equal(await book.isVisible(), false);
  assert.equal(await room.locator('.cafe-keepsakes').isVisible(), false);
  assert.equal(await keepsake.isVisible(), false);
  await activateTemporarilyHidden(keepsake);
  await room.locator('.window-journal').getByText('两座桥之间有一条河。').waitFor();
  await room.screenshot({ path: path.join(previewDirectory, 'cafe-keepsake.png') });
  await room.getByRole('button', { name: '出门' }).click();
  await openHabiticaPanel(page);
  await page.locator('.map-toggle').click();
  const atlas = page.locator('[data-open-atlas]');
  assert.equal(await atlas.isVisible(), false);
  await activateTemporarilyHidden(atlas);
  await page.locator('.travel-notes summary').click();
  await page
    .locator('.travel-notes')
    .getByText(/两座桥之间有一条河/)
    .waitFor();
  await page
    .locator('.map-atlas')
    .screenshot({ path: path.join(previewDirectory, 'travel-notes.png') });
  await page.keyboard.press('Escape');
  await page.locator('.map-panel [data-close]').click();
}

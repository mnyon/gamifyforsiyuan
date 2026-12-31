/**
 * Verify recall from a previous visit and privacy controls for reading history.
 * The export, settings and visibility checks share the same fictional page.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { type CafeFixture, type ReadingCafeWindow, openHabiticaPanel } from './fixture.js';
import { activateTemporarilyHidden } from '../verify-temporary-ui.js';

export async function verifyRecalledMemory({
  page,
  previewDirectory,
  room,
  setPresence,
  remount,
  presence,
  echo,
}: CafeFixture): Promise<void> {
  // Recalled memory is woven into the echo stream with its concrete content.
  await page.evaluate(() => {
    const twoDaysAgo = Date.now() - 2 * 86_400_000;
    localStorage.setItem(
      'verify-reading-cafe-recall:cafe-journal',
      JSON.stringify({
        version: 1,
        visits: [
          {
            id: 'old-visit',
            startedAt: twoDaysAgo,
            entries: [
              { id: 'old-player', kind: 'player', text: '今天下雨了，我在窗边写了一会儿。' },
              { id: 'old-reaction', kind: 'reaction', text: '🌧️', expression: 'quiet' },
            ],
          },
        ],
      }),
    );
    localStorage.setItem(
      'verify-reading-cafe-recall:cafe-memory',
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: 'old-memory',
            kind: 'player-word',
            text: '今天下雨了，我在窗边写了一会儿。',
            source: 'conversation',
            tags: ['下雨'],
            importance: 0.7,
            createdAt: twoDaysAgo,
            visitId: 'old-visit',
            entryId: 'old-player',
          },
        ],
      }),
    );
  });
  await remount('verify-reading-cafe-recall');
  await setPresence(presence());
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText('她从书里抽出一张折过的纸。').waitFor();
  await echo.locator('.cafe-echo-girl').getByText(/雨点/).waitFor();
  await echo
    .locator('.cafe-echo-memory')
    .getByText('「今天下雨了，我在窗边写了一会儿。」')
    .waitFor();
  assert.equal(await room.locator('.cafe-status-extra').textContent(), '距上次见面已有 2 天。');
  assert.equal(await echo.locator('button').count(), 0);
  assert.equal(await room.getByRole('button', { name: '查看上次来访' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '管理记录' }).count(), 0);
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading-echo.png') });
  await room.getByRole('button', { name: '出门' }).click();
}

export async function verifyReadingHistoryAndPrivacy({
  page,
  previewDirectory,
  room,
  setPresence,
  remount,
  presence,
  echo,
  book,
  summary,
}: CafeFixture): Promise<void> {
  // Reading history feeds status and memory; console export stays developer-only.
  await page.evaluate(() =>
    (window as unknown as ReadingCafeWindow).__setCafePages({
      'page-rain': { title: '雨天', text: '窗外下雨的时候，路灯被拉得很长。' },
    }),
  );
  await remount('verify-reading-cafe-pages');
  await setPresence(presence());
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  const weather = await room.locator('.story-room-scene').getAttribute('data-weather');
  assert.equal(
    await room.locator('.cafe-status-main').textContent(),
    weather === 'rain'
      ? '她合上书，正在看雨。'
      : weather === 'snow'
        ? '她在看窗外落雪。'
        : '她合上书，望向街角。',
  );
  const exported = await page.evaluate(() => {
    const api = (window as unknown as ReadingCafeWindow).__gamifyCafe;
    return {
      summary: api.summary(),
      plain: JSON.parse(api.export()) as { memory: { source: string }[] },
      withNotes: JSON.parse(api.export({ notes: true })) as { memory: { source: string }[] },
    };
  });
  assert.ok(exported.summary.visits >= 1);
  assert.ok(exported.summary.memories >= 1);
  assert.equal(
    exported.plain.memory.some(({ source }) => source === 'reading'),
    false,
  );
  assert.equal(
    exported.withNotes.memory.some(({ source }) => source === 'reading'),
    true,
  );
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(() => (window as unknown as ReadingCafeWindow).__gamifyCafe.download()),
  ]);
  assert.match(download.suggestedFilename(), /^gamify-cafe-.*\.json$/);
  await room.getByRole('button', { name: '出门' }).click();

  // Connection settings hold cafe records, visibility and the opt-in developer tool.
  await openHabiticaPanel(page);
  await page.getByRole('button', { name: '连接设置' }).click();
  const settings = page.locator('.cafe-settings');
  await settings.getByRole('heading', { name: '咖啡屋记录' }).waitFor();
  const shareMemory = settings.getByRole('checkbox', { name: '她的记忆' });
  const shareReading = settings.getByRole('checkbox', { name: '最近读写的页面' });
  const developerTools = settings.getByRole('checkbox', { name: '显示开发工具' });
  assert.equal(await shareMemory.isChecked(), true);
  assert.equal(await shareReading.isChecked(), true);
  assert.equal(await developerTools.isChecked(), false);
  assert.ok((await settings.locator('.cafe-record-visit').count()) >= 1);
  await shareMemory.uncheck();
  await page.waitForFunction(
    () =>
      (window as unknown as ReadingCafeWindow).__gamifyCafe.summary().preferences.shareMemory ===
      false,
  );
  await shareMemory.check();
  await page.waitForFunction(
    () =>
      (window as unknown as ReadingCafeWindow).__gamifyCafe.summary().preferences.shareMemory ===
      true,
  );
  await developerTools.check();
  await page.waitForFunction(
    () =>
      (window as unknown as ReadingCafeWindow).__gamifyCafe.summary().preferences.developerTools ===
      true,
  );
  const beforeDelete = await summary();
  const entryRow = settings.locator('.cafe-record-row').filter({ hasText: '她抬头看见了你' });
  await entryRow.getByRole('button', { name: '删除这句' }).click();
  await entryRow.getByRole('button', { name: '确认删除' }).click();
  await entryRow.waitFor({ state: 'detached' });
  const afterDelete = await summary();
  assert.equal(afterDelete.memories, beforeDelete.memories - 1);
  await page.getByRole('button', { name: '连接设置' }).click();

  // Developer tools reveal the in-room visibility panel with a page preview.
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText('她朝你笑了笑。').waitFor();
  const devButton = room.getByRole('button', { name: '她能看到什么' });
  await devButton.waitFor();
  await devButton.click();
  const visibility = room.locator('.cafe-visibility');
  await visibility.getByText('《雨天》').waitFor();
  await visibility.getByText(/共 \d+ 条/).waitFor();
  await room.screenshot({
    path: path.join(previewDirectory, 'story-cafe-reading-developer.png'),
  });
  const panelMemory = visibility.getByRole('checkbox', { name: '她的记忆' });
  await panelMemory.uncheck();
  await page.waitForFunction(
    () =>
      (window as unknown as ReadingCafeWindow).__gamifyCafe.summary().preferences.shareMemory ===
      false,
  );
  assert.equal(await book.isVisible(), false);
  await activateTemporarilyHidden(book);
  await room.getByText('已暂停使用记忆。').waitFor();
  assert.equal(await room.locator('.window-journal article p').innerText(), '');
  await activateTemporarilyHidden(book);
  await panelMemory.check();
  await page.waitForFunction(
    () =>
      (window as unknown as ReadingCafeWindow).__gamifyCafe.summary().preferences.shareMemory ===
      true,
  );
  const panelReading = visibility.getByRole('checkbox', { name: '最近读写的页面' });
  await panelReading.uncheck();
  await page.waitForFunction(
    () =>
      (window as unknown as ReadingCafeWindow).__gamifyCafe.summary().preferences
        .shareReadingWindow === false,
  );
  await visibility.getByText('已关闭。').waitFor();
  await panelReading.check();
  await page.waitForFunction(
    () =>
      (window as unknown as ReadingCafeWindow).__gamifyCafe.summary().preferences
        .shareReadingWindow === true,
  );
  await room.getByRole('button', { name: '出门' }).click();

  // Whole-visit deletion stays in settings; the cafe itself never shows it.
  await openHabiticaPanel(page);
  await page.getByRole('button', { name: '连接设置' }).click();
  await settings.getByRole('heading', { name: '咖啡屋记录' }).waitFor();
  const beforeVisitDelete = await summary();
  const visit = settings.locator('.cafe-record-visit').filter({ hasText: '她朝你笑了笑' });
  await visit.getByRole('button', { name: '删除本次来访' }).click();
  await visit.getByRole('button', { name: '确认删除' }).click();
  await visit.waitFor({ state: 'detached' });
  assert.equal((await summary()).visits, beforeVisitDelete.visits - 1);
  await page.getByRole('button', { name: '连接设置' }).click();
  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__setCafePages({}));
}

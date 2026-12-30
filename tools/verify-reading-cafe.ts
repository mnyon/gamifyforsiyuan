import assert from 'node:assert/strict';
import path from 'node:path';
import type { Locator, Page } from 'playwright-core';
import type { CafePresence } from '../src/features/story/domain/ReadingPresence.js';

interface ReadingCafeWindow {
  __setReadingPresence(value: CafePresence | null): void;
  __setCafePages(value: Record<string, { title: string; text: string }>): void;
  __deliverCafeNotice(text: string, expression?: string): Promise<boolean> | undefined;
  __remountMapView(workspace?: string): void;
  __deferCafeLoads(enabled: boolean): void;
  __pendingCafeLoadCount(): number;
  __resolveCafeLoad(index: number, value: CafePresence): void;
  __gamifyCafe: {
    summary(): {
      visits: number;
      entries: number;
      memories: number;
      traces: number;
      preferences: {
        replyEnabled: boolean;
        shareMemory: boolean;
        shareReadingWindow: boolean;
        developerTools: boolean;
      };
    };
    export(options?: { notes?: boolean; diagnostics?: boolean }): string;
    download(options?: { notes?: boolean; diagnostics?: boolean }): void;
  };
}

async function verifyGirlPortrait(room: Locator): Promise<void> {
  const portrait = room.getByRole('img', { name: '少女立绘' });
  await portrait.waitFor();
  assert.equal(await portrait.evaluate((element) => element.tagName.toLowerCase()), 'svg');
  assert.equal(await portrait.getAttribute('data-character'), 'cafe-regular');
  assert.equal(await portrait.getAttribute('data-pose'), 'bust');
  assert.equal(await portrait.getAttribute('data-expression'), 'looking-room');
}

export async function verifyReadingCafe(
  page: Page,
  pageRef: { id: string; title: string },
  previewDirectory: string,
): Promise<void> {
  const setPresence = (value: CafePresence | null) =>
    page.evaluate(
      (presence) => (window as unknown as ReadingCafeWindow).__setReadingPresence(presence),
      value,
    );
  const remount = (workspace: string) =>
    page.evaluate(
      (key) => (window as unknown as ReadingCafeWindow).__remountMapView(key),
      workspace,
    );
  const summary = () =>
    page.evaluate(() => (window as unknown as ReadingCafeWindow).__gamifyCafe.summary());
  const presence = (): CafePresence => ({
    slotKey: '2026-12-13:dawn',
    characterId: 'cafe-regular',
    item: {
      id: 'reading-item',
      characterId: 'cafe-regular',
      pageId: pageRef.id,
      reason: 'emotional',
      score: 0.8,
    },
    selectedAt: 1,
    forced: false,
  });

  const room = page.getByRole('dialog', { name: '咖啡屋' });
  await setPresence(presence());
  await remount('verify-reading-cafe-lamp');
  const lamp = page.getByRole('button', { name: '进入咖啡屋' });
  await lamp.waitFor();
  assert.equal(await lamp.locator('svg.story-lamp-icon').count(), 1);
  assert.equal(await page.locator('.cafe-entry svg.cafe-lamp-icon').count(), 1);
  await page.mouse.move(0, 0);
  const lampGlow = lamp.locator('.story-lamp__glow');
  const lampTransform = (element: Element) => getComputedStyle(element).transform;
  assert.equal(await lampGlow.evaluate((glow) => getComputedStyle(glow).opacity), '0');
  assert.equal(await lamp.evaluate(lampTransform), 'none');
  assert.notEqual(
    await page
      .locator('.cafe-lamp-icon .story-lamp__glow')
      .evaluate((glow) => getComputedStyle(glow).opacity),
    '0',
  );
  await lamp.screenshot({ path: path.join(previewDirectory, 'story-lamp-idle.png') });
  await lamp.hover();
  const lampLabel = lamp.locator('.story-lamp-label');
  await page.waitForTimeout(300);
  assert.equal(await lampLabel.evaluate((label) => getComputedStyle(label).opacity), '1');
  assert.equal(await lampGlow.evaluate((glow) => getComputedStyle(glow).opacity), '0');
  assert.equal(await lamp.evaluate((node) => node.classList.contains('story-lamp--notice')), false);
  assert.equal(await lamp.evaluate(lampTransform), 'none');
  await lamp.screenshot({ path: path.join(previewDirectory, 'story-lamp-lit.png') });
  await page.screenshot({ path: path.join(previewDirectory, 'story-lamp-entry.png') });
  const desktopViewport = page.viewportSize();
  assert.ok(desktopViewport);
  await page.setViewportSize({ width: 320, height: 720 });
  await page
    .locator('.cafe-entry')
    .screenshot({ path: path.join(previewDirectory, 'story-lamp-mobile.png') });
  await page.setViewportSize(desktopViewport);
  await lamp.click();
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await verifyGirlPortrait(room);
  assert.equal(
    await room
      .locator('.story-room-scene svg.story-room-background[data-background="cafe-night"]')
      .count(),
    1,
  );
  assert.equal(await room.locator('.story-room-scene .story-ambience').count(), 1);
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading-girl.png') });
  await room.getByRole('button', { name: '出门' }).click();

  // Her corner: narrow non-modal sidebar, status, echo stream, quiet mode and closing.
  await setPresence(presence());
  await remount('verify-reading-cafe-girl');
  await page.getByRole('button', { name: '去咖啡屋' }).press('Enter');
  const echo = room.locator('.cafe-echo');
  await echo.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await echo
    .locator('.cafe-echo-girl')
    .getByText(/你也喜欢靠窗坐吗/)
    .waitFor();
  await verifyGirlPortrait(room);
  assert.equal(await room.locator('.story-reading').isVisible(), false);
  assert.equal(await room.locator('.cafe-corner-title').textContent(), '她的角落');
  const weather = await room.locator('.story-room-scene').getAttribute('data-weather');
  assert.equal(
    await room.locator('.cafe-status-main').textContent(),
    weather === 'rain'
      ? '她合上书，正在看雨。'
      : weather === 'snow'
        ? '她在看窗外落雪。'
        : '她合上书，望向街角。',
  );
  assert.equal(await room.getByRole('textbox').count(), 0);
  assert.equal(await room.getByRole('button', { name: '说出来' }).count(), 0);
  assert.equal(await room.getByRole('checkbox', { name: '请她回应' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '她能看到什么' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '收起她的角落' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '收起对话' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '和少女聊聊' }).count(), 0);
  const wideViewport = page.viewportSize();
  assert.ok(wideViewport);
  const panelBox = await room.boundingBox();
  const sceneBox = await room.locator('.story-room-scene').boundingBox();
  const cornerBox = await room.locator('.story-dialogue').boundingBox();
  assert.ok(panelBox && sceneBox && cornerBox);
  assert.ok(panelBox.width >= 340 && panelBox.width <= 400);
  assert.ok(panelBox.x > wideViewport.width * 0.5);
  assert.ok(Math.abs(sceneBox.width - cornerBox.width) < 2);
  assert.ok(sceneBox.height >= 140 && sceneBox.height <= 220);
  assert.ok(sceneBox.y < cornerBox.y && cornerBox.height > sceneBox.height);
  assert.equal(await room.evaluate((node) => (node as HTMLDialogElement).matches(':modal')), false);
  assert.match(
    await room
      .locator('.story-dialogue-portrait')
      .evaluate((node) => getComputedStyle(node).filter),
    /sepia/,
  );
  assert.equal(
    await room.locator('.story-room-background').evaluate((node) => getComputedStyle(node).filter),
    'none',
  );
  const book = room.getByRole('button', { name: '窗边手记' });
  const panorama = room.getByRole('button', { name: '全景', exact: true });
  await book.click();
  await room.getByText(/纸页还是空的/).waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await book.evaluate((el) => el.matches(':focus')));
  await panorama.click();
  const study = room.getByLabel('立绘试览');
  await study.selectOption('holding');
  await room.locator('.cafe-study-art[data-pose="holding"]').waitFor();
  await room.screenshot({ path: path.join(previewDirectory, 'cafe-study.png') });
  const periods = new Set<string | null>();
  for (const hour of [2, 6, 10, 13, 17, 21]) {
    await page.evaluate((h) => {
      Reflect.get(window, '__refreshSky')(h);
    }, hour);
    if (hour === 21)
      await room.locator('.story-room-scene').screenshot({
        path: path.join(previewDirectory, 'market-cafe.png'),
        style:
          '.story-room-scene :is(button,select,.cafe-keepsakes) { visibility:hidden!important }',
        animations: 'disabled',
      });
    periods.add(await room.locator('.story-room-background').getAttribute('data-period'));
    await room
      .locator('.story-room-scene')
      .screenshot({ path: path.join(previewDirectory, 'light-' + hour + '.png') });
  }
  assert.equal(periods.size, 6);
  await page.evaluate(() => {
    Reflect.get(window, '__refreshSky')();
  });
  await study.selectOption('bust');
  await verifyGirlPortrait(room);
  assert.ok(await room.evaluate((el) => el.matches(':modal')));
  await book.click();
  await page.keyboard.press('Escape');
  assert.ok(await room.evaluate((el) => el.matches(':modal')));
  assert.ok((await room.boundingBox())!.width > panelBox.width);
  await room.screenshot({ path: path.join(previewDirectory, 'cafe-panorama.png') });
  await page.setViewportSize({ width: 320, height: 720 });
  await room.screenshot({ path: path.join(previewDirectory, 'cafe-panorama-mobile.png') });
  await page.keyboard.press('Escape');
  await panorama.waitFor();
  assert.equal(await room.evaluate((el) => el.matches(':modal')), false);
  const conversation = room.locator('.cafe-conversation');
  assert.equal(await conversation.evaluate((node) => node.scrollWidth <= node.clientWidth), true);
  await room.screenshot({
    path: path.join(previewDirectory, 'story-cafe-reading-girl-narrow.png'),
  });
  await page.setViewportSize(wideViewport);
  assert.equal(await room.getByRole('button', { name: '安静坐一会儿' }).count(), 0);
  assert.equal(await room.locator('.cafe-actions').count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await room.isVisible(), false);
  await page.getByRole('button', { name: '进入咖啡屋' }).click();
  await echo.getByText('她朝你笑了笑。').waitFor();
  await book.click();
  await room
    .locator('.window-journal blockquote')
    .filter({ hasText: /你也喜欢靠窗坐吗/ })
    .waitFor();
  assert.equal(await echo.isVisible(), false);
  await room.screenshot({ path: path.join(previewDirectory, 'cafe-window-journal.png') });
  await room.getByRole('button', { name: '合上手记' }).click();
  await page.getByRole('button', { name: '收起咖啡屋' }).click();
  assert.equal(await room.isVisible(), false);

  // Later visit moments: opened page, recent writing and reunion.
  await remount('verify-reading-cafe-girl');
  await setPresence({
    ...presence(),
    regularMapReadingOpened: true,
    mapReadingReason: 'structure-gap',
  });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText('她注意到你翻开了她在地图上推荐的那一页。').waitFor();
  await echo.locator('.cafe-echo-emoji').getByText('📖', { exact: true }).waitFor();
  await echo.locator('.cafe-echo-girl').getByText(/书签/).waitFor();
  await room.screenshot({ path: path.join(previewDirectory, 'cafe-map-voice.png') });
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-girl');
  await setPresence({ ...presence(), hasRecentWriting: true });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText('她看见你最近又写了一些。').waitFor();
  await book.press('Enter');
  const earlier = room.getByRole('button', { name: '更早', exact: true });
  const later = room.getByRole('button', { name: '更近', exact: true });
  assert.ok(await earlier.isEnabled());
  await earlier.click();
  assert.ok(await later.isEnabled());
  await later.click();
  await page.keyboard.press('Escape');
  await echo.locator('.cafe-echo-emoji').getByText('✍️', { exact: true }).waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-girl');
  await setPresence(presence());
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText('她朝你笑了笑。').waitFor();
  await echo.locator('.cafe-echo-emoji').getByText('🙂', { exact: true }).waitFor();
  assert.equal(await room.locator('.cafe-status-extra').isVisible(), false);
  await room.getByRole('button', { name: '出门' }).click();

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
  assert.equal(await room.locator('.cafe-status-main').textContent(), '她正看着《雨天》');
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
  await book.click();
  await room.getByText('已暂停使用记忆。').waitFor();
  assert.equal(await room.locator('.window-journal article p').innerText(), '');
  await book.click();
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

  // A real browser edit lights the lamp; opening her corner reads it once.
  await remount('verify-reading-cafe-notice');
  await setPresence(presence());
  await page.evaluate(() => {
    const editor = document.createElement('div');
    editor.id = 'notice-test-editor';
    editor.className = 'protyle-wysiwyg';
    editor.contentEditable = 'true';
    const block = document.createElement('div');
    block.dataset.nodeId = '20260101000000-0000001';
    block.textContent = '下雨了';
    editor.append(block);
    document.body.append(editor);
    editor.focus();
  });
  await page.keyboard.press('End');
  await page.keyboard.insertText('今天读到了新的内容'.repeat(14));
  const noticeLamp = page.getByRole('button', { name: '她有事想说' });
  await noticeLamp.waitFor();
  assert.equal(
    await noticeLamp.evaluate((node) => node.classList.contains('story-lamp--notice')),
    true,
  );
  assert.ok(
    Number(
      await noticeLamp
        .locator('.story-lamp__glow')
        .evaluate((node) => getComputedStyle(node).opacity),
    ) > 0.5,
  );
  assert.equal(
    await page
      .locator('.cafe-entry')
      .evaluate((node) => node.classList.contains('cafe-entry--notice')),
    true,
  );
  const cafeEntry = page.getByRole('button', { name: /去咖啡屋.*她有话想说/ });
  await cafeEntry.screenshot({ path: path.join(previewDirectory, 'cafe-entry-notice.png') });
  await page.screenshot({ path: path.join(previewDirectory, 'story-lamp-notice.png') });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('刚才那一页又长了一截。我的咖啡还没凉呢。').waitFor();
  assert.equal(
    await room.locator('.cafe-echo-girl').first().textContent(),
    '刚才那一页又长了一截。我的咖啡还没凉呢。',
  );
  await room.getByRole('button', { name: '出门' }).click();
  assert.equal(
    await page
      .locator('.cafe-entry')
      .evaluate((node) => node.classList.contains('cafe-entry--notice')),
    false,
  );
  assert.equal(await page.getByRole('button', { name: '进入咖啡屋' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: '她有事想说' }).count(), 0);
  assert.equal(await cafeEntry.count(), 0);
  assert.equal(await page.getByRole('button', { name: /去咖啡屋.*窗边留了座/ }).isVisible(), true);
  await page.locator('#notice-test-editor').evaluate((editor) => editor.remove());

  // A live notice appends to the open echo stream.
  await remount('verify-reading-cafe-notice-live');
  const liveEcho = room.locator('.cafe-echo');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await liveEcho.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await book.click();
  const delivered = await page.evaluate(() =>
    (window as unknown as ReadingCafeWindow).__deliverCafeNotice(
      '你把刚才那一段改了又改。我都看见了。',
    ),
  );
  assert.equal(delivered, true);
  assert.ok(await room.locator('.window-journal').isVisible());
  await book.click();
  assert.equal(await liveEcho.locator('.cafe-echo-girl').count(), 1);
  assert.equal(await liveEcho.locator('.cafe-echo-action').count(), 0);
  await liveEcho.getByText('你把刚才那一段改了又改。我都看见了。').waitFor();
  await verifyGirlPortrait(room);
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-ambience');
  await setPresence(presence());
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  const drop = room.locator('.story-ambience__drop').first();
  const steam = room.locator('.story-ambience__steam ellipse').first();
  assert.equal(
    await drop.evaluate((node) => getComputedStyle(node).animationName),
    'cafe-rain-fall',
  );
  assert.equal(
    await steam.evaluate((node) => getComputedStyle(node).animationName),
    'cafe-steam-rise',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await drop.evaluate((node) => getComputedStyle(node).animationName), 'none');
  assert.equal(await steam.evaluate((node) => getComputedStyle(node).animationName), 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await room.getByRole('button', { name: '出门' }).click();

  await setPresence({ ...presence(), item: null });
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
  await page.getByRole('button', { name: '连接设置' }).click();
  await shelf.locator('summary').first().click();
  await shelf.getByRole('button', { name: '停用' }).click();
  await shelf.getByRole('button', { name: '移除' }).click();
  await shelf.getByRole('button', { name: '确认移除' }).click();
  await shelf.getByText('尚未导入作品。').waitFor();
  await page.getByRole('button', { name: '连接设置' }).click();
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const keepsake = room.getByRole('button', { name: '翻看绿线轴的手记' });
  await keepsake.click();
  await room.locator('.window-journal').getByText('两座桥之间有一条河。').waitFor();
  await room.screenshot({ path: path.join(previewDirectory, 'cafe-keepsake.png') });
  await room.getByRole('button', { name: '出门' }).click();
  await page.locator('.map-toggle').click();
  await page.getByRole('button', { name: '世界志', exact: true }).click();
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
  await remount('verify-reading-cafe-empty');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  assert.equal(await room.getByRole('button', { name: '去看看这一页' }).count(), 0);
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  // A closed visit's delayed response cannot replace the reopened visit.
  await remount('verify-reading-cafe-stale-load');
  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__deferCafeLoads(true));
  const openCafe = page.getByRole('button', { name: '去咖啡屋' });
  const waitForLoad = (count: number) =>
    page.waitForFunction(
      (expected) => (window as unknown as ReadingCafeWindow).__pendingCafeLoadCount() === expected,
      count,
    );
  await openCafe.click();
  await waitForLoad(1);
  await room.getByRole('button', { name: '出门' }).click();
  await openCafe.click();
  await waitForLoad(2);
  const currentCue = echo.getByText('她注意到你翻开了她在地图上推荐的那一页。');
  await page.evaluate(
    (value) => (window as unknown as ReadingCafeWindow).__resolveCafeLoad(1, value),
    { ...presence(), regularMapReadingOpened: true },
  );
  await currentCue.waitFor();
  await page.evaluate(
    async (value) => {
      (window as unknown as ReadingCafeWindow).__resolveCafeLoad(0, value);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    },
    { ...presence(), hasRecentWriting: true },
  );
  assert.equal(await currentCue.isVisible(), true);
  assert.equal(await echo.getByText('她看见你最近又写了一些。').count(), 0);
  assert.equal((await summary()).visits, 1);
  await room.getByRole('button', { name: '出门' }).click();

  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__deferCafeLoads(false));
  await setPresence(null);
}

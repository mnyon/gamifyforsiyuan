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

async function verifyPortrait(room: Locator, guest: string, asset: string): Promise<Locator> {
  const portrait = room.getByRole('img', { name: `${guest}立绘` });
  await portrait.waitFor();
  const src = await portrait.getAttribute('src');
  assert.equal(src?.split('/').at(-1), asset);
  await portrait.evaluate((image: HTMLImageElement) => image.decode());
  return portrait;
}

async function verifyCodePortrait(
  room: Locator,
  guest: string,
  character: string,
  expression: string,
): Promise<Locator> {
  const portrait = room.getByRole('img', { name: `${guest}立绘` });
  await portrait.waitFor();
  assert.equal(await portrait.evaluate((element) => element.tagName.toLowerCase()), 'svg');
  assert.equal(await portrait.getAttribute('data-character'), character);
  assert.equal(await portrait.getAttribute('data-pose'), 'bust');
  assert.equal(await portrait.getAttribute('data-expression'), expression);
  return portrait;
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
  const presence = (characterId: CafePresence['characterId']): CafePresence => ({
    slotKey: '2026-12-13:dawn',
    characterId,
    item: {
      id: 'reading-item',
      characterId,
      pageId: pageRef.id,
      reason: characterId === 'map-visitor' ? 'visual-density' : 'emotional',
      score: 0.8,
    },
    selectedAt: 1,
    forced: false,
  });

  const room = page.getByRole('dialog', { name: '咖啡屋' });
  await setPresence(presence('cafe-regular'));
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
  await verifyCodePortrait(room, '少女', 'cafe-regular', 'looking-room');
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading-girl.png') });
  await room.getByRole('button', { name: '出门' }).click();

  await setPresence(presence('map-visitor'));
  await remount('verify-reading-cafe-sheep');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const sheepGreeting = room.getByRole('button', { name: '和羊女士聊聊' });
  const sheepPortrait = room.getByRole('img', { name: '羊女士立绘' });
  const recommendation = room.getByRole('button', { name: '去看看这一页' });
  await sheepGreeting.waitFor({ timeout: 3000 });
  assert.equal(
    await room
      .locator('.story-room-scene svg.story-room-background[data-background="cafe-night"]')
      .count(),
    1,
  );
  assert.equal(await room.locator('.story-room-scene .story-ambience').count(), 1);
  assert.equal(await sheepPortrait.isVisible(), false);
  assert.equal(await recommendation.count(), 0);
  await sheepGreeting.press('Enter');
  await room.getByText('我读得慢，常被图边的小字和页角的留白绊住。', { exact: false }).waitFor();
  await verifyPortrait(room, '羊女士', 'story-sheep-dialogue.png');
  assert.equal(await room.locator('.story-reading').isVisible(), false);
  assert.equal(await room.locator('.story-task-progress').count(), 0);
  assert.equal(await room.locator('.story-agreement').count(), 0);
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading.png') });
  await room.getByRole('button', { name: '继续', exact: true }).click();
  await room.getByText('这一页，你也可以从最想多看一眼的地方读起。').waitFor();
  await room.getByRole('button', { name: '收起对话' }).click();
  assert.equal(await sheepPortrait.isVisible(), false);
  assert.equal(await sheepGreeting.evaluate((button) => button.matches(':focus')), true);
  await room.getByRole('button', { name: '出门' }).click();

  // Her corner: narrow non-modal sidebar, status, echo stream, quiet mode and closing.
  await setPresence(presence('cafe-regular'));
  await remount('verify-reading-cafe-girl');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const echo = room.locator('.cafe-echo');
  await echo.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await verifyCodePortrait(room, '少女', 'cafe-regular', 'looking-room');
  assert.equal(await room.locator('.story-reading').isVisible(), false);
  assert.equal(await room.locator('.cafe-corner-title').textContent(), '她的角落');
  assert.equal(await room.locator('.cafe-status-main').textContent(), '她合上书，正在看雨。');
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
  assert.ok(sceneBox.height >= 140 && sceneBox.height <= 200);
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
  await page.setViewportSize({ width: 320, height: 720 });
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
  await page.getByRole('button', { name: '收起咖啡屋' }).click();
  assert.equal(await room.isVisible(), false);

  // Later visit moments: opened page, recent writing and reunion.
  await remount('verify-reading-cafe-girl');
  await setPresence({ ...presence('cafe-regular'), regularMapReadingOpened: true });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText('她注意到你翻开了她指过的那一页。').waitFor();
  await echo.locator('.cafe-echo-emoji').getByText('📖', { exact: true }).waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-girl');
  await setPresence({ ...presence('cafe-regular'), hasRecentWriting: true });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText('她看见你最近又写了一些。').waitFor();
  await echo.locator('.cafe-echo-emoji').getByText('✍️', { exact: true }).waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-girl');
  await setPresence(presence('cafe-regular'));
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
  await setPresence(presence('cafe-regular'));
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText('她想起你上次说过的话。').waitFor();
  await echo
    .locator('.cafe-echo-memory')
    .getByText('「今天下雨了，我在窗边写了一会儿。」')
    .waitFor();
  assert.equal(await room.locator('.cafe-status-extra').textContent(), '她等了你2天。');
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
  await setPresence(presence('cafe-regular'));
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

  // Pending notice lights the lamp and entry button; opening her corner reads it once.
  await page.evaluate(() => {
    localStorage.setItem(
      'verify-reading-cafe-notice:cafe-notice',
      JSON.stringify({
        version: 1,
        progress: { pageId: 'page-rain', deleted: 0, count: 1 },
        pending: {
          id: 'notice-1',
          text: '你把《雨天》里的那一段改了又改。我都看见了。',
          expression: 'looking-room',
          createdAt: Date.now(),
          pageId: 'page-rain',
        },
      }),
    );
  });
  await remount('verify-reading-cafe-notice');
  await setPresence(presence('cafe-regular'));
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
  await page.screenshot({ path: path.join(previewDirectory, 'story-lamp-notice.png') });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('你把《雨天》里的那一段改了又改。我都看见了。').waitFor();
  assert.equal(
    await room.locator('.cafe-echo-girl').first().textContent(),
    '你把《雨天》里的那一段改了又改。我都看见了。',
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

  // A live notice appends to the open echo stream.
  await remount('verify-reading-cafe-notice-live');
  const liveEcho = room.locator('.cafe-echo');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await liveEcho.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  const delivered = await page.evaluate(() =>
    (window as unknown as ReadingCafeWindow).__deliverCafeNotice(
      '你把刚才那一段改了又改。我都看见了。',
    ),
  );
  assert.equal(delivered, true);
  await liveEcho.getByText('你把刚才那一段改了又改。我都看见了。').waitFor();
  await verifyCodePortrait(room, '少女', 'cafe-regular', 'looking-room');
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-ambience');
  await setPresence(presence('cafe-regular'));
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

  await setPresence({ ...presence('cafe-regular'), item: null });
  await remount('verify-reading-cafe-empty');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  assert.equal(await recommendation.count(), 0);
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await setPresence({ ...presence('map-visitor'), slotKey: '2026-12-13:dawn' });
  await remount('verify-reading-cafe-change');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByRole('button', { name: '出门' }).click();
  await setPresence({ ...presence('trail-partner'), slotKey: '2026-12-13:afternoon' });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('这次在屋里的是旅伴。').waitFor();
  const viewport = page.viewportSize();
  assert.ok(viewport);
  await page.setViewportSize({ width: 320, height: 720 });
  try {
    const partnerGreeting = room.getByRole('button', { name: '和旅伴聊聊' });
    const scene = room.locator('.story-room-scene');
    assert.equal(await scene.locator('svg.story-room-background').count(), 1);
    await partnerGreeting.click();
    await room.getByText('走长路的时候，我只看前面那一段。', { exact: false }).waitFor();
    const portrait = await verifyPortrait(room, '旅伴', 'story-partner-dialogue.png');
    const frame = await scene.boundingBox();
    const art = await portrait.boundingBox();
    assert.ok(frame && art);
    assert.ok(art.x >= frame.x && art.x + art.width <= frame.x + frame.width);
    assert.ok(art.y >= frame.y && Math.abs(art.y + art.height - frame.y - frame.height) < 1);
    await page.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading-narrow.png') });
    await room.getByRole('button', { name: '继续', exact: true }).click();
    await room.getByText('今天读一段就够了。剩下的路，下次再走。').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await scene.locator('svg.story-room-background').count(), 1);
    assert.equal(await partnerGreeting.evaluate((button) => button.matches(':focus')), true);
    await room.getByRole('button', { name: '出门' }).click();
  } finally {
    await page.setViewportSize(viewport);
  }
  await setPresence({ ...presence('trail-partner'), slotKey: '2026-12-13:dusk' });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByRole('button', { name: '和旅伴聊聊' }).waitFor();
  assert.equal(await room.locator('.story-reading-change').count(), 0);
  await room.getByRole('button', { name: '出门' }).click();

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
  await page.evaluate(
    (value) => (window as unknown as ReadingCafeWindow).__resolveCafeLoad(1, value),
    presence('map-visitor'),
  );
  await sheepGreeting.waitFor();
  await page.evaluate(
    (value) => (window as unknown as ReadingCafeWindow).__resolveCafeLoad(0, value),
    presence('cafe-regular'),
  );
  assert.deepEqual(await room.locator('.story-room-guest-actions button').allTextContents(), [
    '和羊女士聊聊',
  ]);
  await sheepGreeting.click();
  await verifyPortrait(room, '羊女士', 'story-sheep-dialogue.png');
  await room.getByRole('button', { name: '出门' }).click();

  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__deferCafeLoads(false));
  await setPresence(null);
}

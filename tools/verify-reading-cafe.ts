import assert from 'node:assert/strict';
import path from 'node:path';
import type { Locator, Page } from 'playwright-core';
import type { CafePresence } from '../src/features/story/domain/ReadingPresence.js';

interface ReadingCafeWindow {
  __setReadingPresence(value: CafePresence | null): void;
  __setCafePages(value: Record<string, { title: string; text: string }>): void;
  __setCafeModel(mode: 'off' | 'ok' | 'fail'): void;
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
  assert.equal(await lampGlow.evaluate((glow) => getComputedStyle(glow).opacity), '1');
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

  await setPresence(presence('cafe-regular'));
  await remount('verify-reading-cafe-girl');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await verifyCodePortrait(room, '少女', 'cafe-regular', 'looking-room');
  assert.equal(await room.locator('.story-reading').isVisible(), false);
  const wideViewport = page.viewportSize();
  assert.ok(wideViewport);
  await page.setViewportSize({ width: 320, height: 720 });
  const conversation = room.locator('.cafe-conversation');
  assert.equal(await conversation.evaluate((node) => node.scrollWidth <= node.clientWidth), true);
  assert.equal(await room.getByRole('textbox', { name: '对少女说' }).isVisible(), true);
  assert.equal(await room.getByRole('checkbox', { name: '请她回应' }).isVisible(), true);
  await room.screenshot({
    path: path.join(previewDirectory, 'story-cafe-reading-girl-narrow.png'),
  });
  await page.setViewportSize(wideViewport);
  await room.getByRole('button', { name: '出门' }).click();

  // Free conversation, local statistical reactions, visibility settings and moments.
  await setPresence(presence('cafe-regular'));
  await remount('verify-reading-cafe-girl-flow');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const input = room.getByRole('textbox', { name: '对少女说' });
  const transcript = room.getByRole('region', { name: '来访记录' });
  const replyToggle = room.getByRole('checkbox', { name: '请她回应' });
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  assert.equal(await replyToggle.isChecked(), true);
  await input.fill('今天下雨了，有点累。');
  await room.getByRole('button', { name: '说出来' }).click();
  await transcript.locator('.cafe-entry-player').getByText('今天下雨了，有点累。').waitFor();
  await transcript.locator('.cafe-entry-emoji').getByText('🌧️', { exact: true }).waitFor();
  await verifyCodePortrait(room, '少女', 'cafe-regular', 'quiet');
  const trace = transcript.locator('.cafe-entry-trace').first();
  await trace.locator('summary').click();
  await trace.getByText('本轮输入：今天下雨了，有点累。').waitFor();
  await trace.getByText(/情绪：疲惫/).waitFor();
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading-reaction.png') });

  await replyToggle.uncheck();
  const reactionsBefore = await transcript.locator('.cafe-entry-reaction').count();
  await input.fill('这句话只记在本机。');
  await room.getByRole('button', { name: '说出来' }).click();
  await transcript.locator('.cafe-entry-player').getByText('这句话只记在本机。').waitFor();
  assert.equal(await transcript.locator('.cafe-entry-reaction').count(), reactionsBefore);
  await replyToggle.check();

  await room.getByRole('button', { name: '她能看到什么' }).click();
  const memoryToggle = room.getByRole('checkbox', { name: '她的记忆' });
  const windowToggle = room.getByRole('checkbox', { name: '最近读写的页面' });
  assert.equal(await memoryToggle.isChecked(), true);
  await windowToggle.uncheck();
  await page.waitForFunction(() => {
    const api = (window as unknown as ReadingCafeWindow).__gamifyCafe;
    return api.summary().preferences.shareReadingWindow === false;
  });
  await windowToggle.check();
  await room.getByRole('button', { name: '她能看到什么' }).click();

  await room.getByRole('button', { name: '安静坐一会儿' }).click();
  await transcript.getByText(/你们一起听了一会儿窗外的雨/).waitFor();
  await room.getByRole('button', { name: '收起对话' }).click();
  await room.getByRole('button', { name: '和少女聊聊' }).click();
  assert.equal(
    await transcript.locator('.cafe-entry-player').getByText('今天下雨了，有点累。').count(),
    1,
  );
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-girl-flow');
  await setPresence({ ...presence('cafe-regular'), regularMapReadingOpened: true });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她注意到你翻开了她指过的那一页。').waitFor();
  await transcript.locator('.cafe-entry-emoji').getByText('📖', { exact: true }).waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-girl-flow');
  await setPresence({ ...presence('cafe-regular'), hasRecentWriting: true });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她看见你最近又写了一些。').waitFor();
  await transcript.locator('.cafe-entry-emoji').getByText('✍️', { exact: true }).waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-girl-flow');
  await setPresence(presence('cafe-regular'));
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她想起你上次说过的话。').waitFor();
  await transcript.locator('.cafe-entry-emoji').getByText('💭', { exact: true }).waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  // Reading-window pages become note memories and feed recall; console export stays developer-only.
  await page.evaluate(() =>
    (window as unknown as ReadingCafeWindow).__setCafePages({
      'page-rain': { title: '雨天', text: '窗外下雨的时候，路灯被拉得很长。' },
    }),
  );
  await remount('verify-reading-cafe-pages');
  await setPresence(presence('cafe-regular'));
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await input.fill('今天又下雨了');
  await room.getByRole('button', { name: '说出来' }).click();
  await transcript.locator('.cafe-entry-player').getByText('今天又下雨了').waitFor();
  await transcript.locator('.cafe-entry-action').getByText('她想起你写过的那一页。').waitFor();
  const pageTrace = transcript.locator('.cafe-entry-trace').first();
  await pageTrace.locator('summary').click();
  await pageTrace.getByText('页面：雨天').waitFor();
  const exported = await page.evaluate(() => {
    const api = (window as unknown as ReadingCafeWindow).__gamifyCafe;
    return {
      summary: api.summary(),
      plain: JSON.parse(api.export()) as { memory: { source: string }[] },
      withNotes: JSON.parse(api.export({ notes: true })) as { memory: { source: string }[] },
    };
  });
  assert.ok(exported.summary.visits >= 1);
  assert.ok(exported.summary.traces >= 1);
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
  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__setCafePages({}));

  const drop = room.locator('.story-ambience__drop').first();
  const steam = room.locator('.story-ambience__steam ellipse').first();
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她想起你上次说过的话。').waitFor();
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

  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__setCafeModel('ok'));
  await remount('verify-reading-cafe-model');
  await setPresence(presence('cafe-regular'));
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await input.fill('今天读了一首诗。');
  await room.getByRole('button', { name: '说出来' }).click();
  await transcript
    .locator('.cafe-entry-girl p')
    .getByText('我听见你说「今天读了一首诗。」了。')
    .waitFor();
  await verifyCodePortrait(room, '少女', 'cafe-regular', 'smiling');
  const modelTrace = transcript.locator('.cafe-entry-trace').first();
  await modelTrace.locator('summary').click();
  await modelTrace.getByText('来源：思源 AI').waitFor();
  await modelTrace.getByText(/回应：smiling · 我听见你说/).waitFor();
  const modelExport = await page.evaluate(
    () =>
      JSON.parse((window as unknown as ReadingCafeWindow).__gamifyCafe.export()) as {
        memory: { kind: string; text: string }[];
      },
  );
  assert.ok(
    modelExport.memory.some(
      ({ kind, text }) => kind === 'remembered' && text === '她记得你今天说过的话。',
    ),
  );
  await room.getByRole('button', { name: '出门' }).click();

  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__setCafeModel('fail'));
  await remount('verify-reading-cafe-model-fail');
  await setPresence(presence('cafe-regular'));
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await input.fill('今天下雨了，有点累。');
  await room.getByRole('button', { name: '说出来' }).click();
  await transcript.locator('.cafe-entry-emoji').getByText('🌧️', { exact: true }).waitFor();
  await room
    .getByRole('status')
    .getByText(/模型暂时没有回应/)
    .waitFor();
  await room.getByRole('button', { name: '出门' }).click();
  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__setCafeModel('off'));

  await setPresence({ ...presence('cafe-regular'), item: null });
  await remount('verify-reading-cafe-empty');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  assert.equal(await recommendation.count(), 0);
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await verifyCafeJournal(page, () => remount('verify-cafe-journal'));
  await verifyCafeReaction(page, () => remount('verify-cafe-reply'));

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
    await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading-narrow.png') });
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

async function verifyCafeJournal(page: Page, remount: () => Promise<unknown>): Promise<void> {
  await remount();
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  const enter = page.getByRole('button', { name: '去咖啡屋' });
  const leave = room.getByRole('button', { name: '出门' });
  const input = room.getByRole('textbox', { name: '对少女说' });
  const transcript = room.getByRole('region', { name: '来访记录' });
  const playerLine = '我把故事的最后一句改了三次。\n后来还是用了第一句。';
  await enter.click();
  await input.fill(playerLine);
  await room.getByRole('button', { name: '说出来' }).click();
  await transcript
    .locator('.cafe-entry-player')
    .getByText(/我把故事的最后一句改了三次/)
    .waitFor();
  await room.getByRole('button', { name: '安静坐一会儿' }).click();
  await transcript.getByText(/你们一起听了一会儿窗外的雨/).waitFor();
  await room.getByRole('button', { name: '收起对话' }).click();
  await room.getByRole('button', { name: '和少女聊聊' }).click();
  assert.equal(
    await transcript
      .locator('.cafe-entry-player')
      .getByText(/我把故事的最后一句改了三次/)
      .count(),
    1,
  );
  await leave.click();

  await remount();
  await enter.click();
  await transcript.getByText('她想起你上次说过的话。').waitFor();
  const beforeDelete = await page.evaluate(() =>
    (window as unknown as ReadingCafeWindow).__gamifyCafe.summary(),
  );
  await transcript.getByRole('button', { name: '查看上次来访' }).click();
  const oldVisit = transcript.locator('section').filter({ hasText: '改了三次' });
  const playerRow = oldVisit.locator('.cafe-entry-player').filter({ hasText: '改了三次' });
  assert.match(await playerRow.innerText(), /改了三次。\n后来还是用了第一句/);
  await room.getByRole('button', { name: '管理记录' }).click();
  await playerRow.getByRole('button', { name: '删除这句' }).click();
  await playerRow.getByRole('button', { name: '确认删除' }).click();
  await playerRow.waitFor({ state: 'detached' });
  const afterDelete = await page.evaluate(() =>
    (window as unknown as ReadingCafeWindow).__gamifyCafe.summary(),
  );
  assert.equal(afterDelete.memories, beforeDelete.memories - 1);
  await oldVisit.getByRole('button', { name: '删除本次来访' }).click();
  await oldVisit.getByRole('button', { name: '确认删除' }).click();
  await oldVisit.waitFor({ state: 'detached' });
  await leave.click();

  await remount();
  await enter.click();
  await transcript.getByRole('button', { name: '查看上次来访' }).click();
  assert.equal(
    await transcript
      .locator('.cafe-entry-player')
      .getByText(/我把故事的最后一句改了三次/)
      .count(),
    0,
  );
  await leave.click();
}

async function verifyCafeReaction(page: Page, remount: () => Promise<unknown>): Promise<void> {
  await remount();
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const input = room.getByRole('textbox', { name: '对少女说' });
  const transcript = room.getByRole('region', { name: '来访记录' });
  const replyToggle = room.getByRole('checkbox', { name: '请她回应' });
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await replyToggle.uncheck();
  await page.waitForFunction(() => {
    const api = (window as unknown as ReadingCafeWindow).__gamifyCafe;
    return api.summary().preferences.replyEnabled === false;
  });
  await input.fill('只记下来的一句话。');
  await room.getByRole('button', { name: '说出来' }).click();
  await transcript.locator('.cafe-entry-player').getByText('只记下来的一句话。').waitFor();
  assert.equal(await transcript.locator('.cafe-entry-reaction').count(), 1);
  await room.getByRole('button', { name: '出门' }).click();

  await remount();
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('她想起你上次说过的话。').waitFor();
  assert.equal(await room.getByRole('checkbox', { name: '请她回应' }).isChecked(), false);
  await room.getByRole('button', { name: '出门' }).click();
}

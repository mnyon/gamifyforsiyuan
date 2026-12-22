import assert from 'node:assert/strict';
import path from 'node:path';
import type { Locator, Page } from 'playwright-core';
import type { CafePresence } from '../src/features/story/domain/ReadingPresence.js';

interface ReadingCafeWindow {
  __setReadingPresence(value: CafePresence | null): void;
  __remountMapView(workspace?: string): void;
  __deferCafeLoads(enabled: boolean): void;
  __pendingCafeLoadCount(): number;
  __resolveCafeLoad(index: number, value: CafePresence): void;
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
  await room.getByText('这边还有个空位。').waitFor();
  const roomBox = await room.boundingBox();
  const sceneBox = await room.locator('.story-room-scene').boundingBox();
  const panelBox = await room.locator('.story-dialogue').boundingBox();
  const portraitBox = await room.locator('svg.story-dialogue-portrait').boundingBox();
  assert.ok(roomBox && sceneBox && panelBox && portraitBox);
  const innerFrame = await room.evaluate((dialog) => ({
    width: dialog.clientWidth,
    height: dialog.clientHeight,
  }));
  assert.ok(
    Math.abs(roomBox.width / roomBox.height - 16 / 9) < 0.03,
    'Full-bleed cafe conversation keeps the 16:9 canvas',
  );
  assert.ok(
    Math.abs(sceneBox.width - innerFrame.width) < 1 &&
      Math.abs(sceneBox.height - innerFrame.height) < 1,
    'Cafe scene fills the conversation frame',
  );
  assert.ok(
    panelBox.x + panelBox.width <= roomBox.x + roomBox.width &&
      roomBox.x + roomBox.width - (panelBox.x + panelBox.width) <= 4 &&
      panelBox.width / roomBox.width > 0.34 &&
      panelBox.width / roomBox.width < 0.41,
    'Conversation sits as an inset panel on the right',
  );
  assert.ok(
    portraitBox.x + portraitBox.width <= panelBox.x + 1,
    'Dialogue panel leaves the girl visible on the left',
  );
  const suggestions = room.getByRole('group', { name: '建议回应' });
  assert.equal(await suggestions.getByRole('button', { name: '再坐一会儿' }).isVisible(), true);
  assert.equal(await suggestions.getByRole('button', { name: '安静坐一会儿' }).isVisible(), true);
  assert.equal(await room.getByRole('button', { name: '管理记录' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '用思源 AI 回应' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '收起对话' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '和少女聊聊' }).count(), 0);
  assert.equal(await room.getByText(/会保存在思源工作空间/).count(), 0);
  assert.equal(await room.getByRole('button', { name: '看全景' }).isVisible(), true);
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading-girl.png') });
  await room.getByRole('button', { name: '看全景' }).click();
  await room.locator('.story-dialogue').waitFor({ state: 'hidden' });
  assert.equal(await room.getByRole('button', { name: '继续交谈' }).isVisible(), true);
  await room.screenshot({
    path: path.join(previewDirectory, 'story-cafe-reading-girl-panorama.png'),
  });
  await room.getByRole('button', { name: '继续交谈' }).click();
  await room.locator('.story-dialogue').waitFor({ state: 'visible' });
  assert.equal(await room.getByRole('button', { name: '看全景' }).isVisible(), true);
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
  await room.getByText('这边还有个空位。').waitFor();
  await verifyCodePortrait(room, '少女', 'cafe-regular', 'looking-room');
  assert.equal(await room.locator('.story-reading').isVisible(), false);
  const wideViewport = page.viewportSize();
  assert.ok(wideViewport);
  await page.setViewportSize({ width: 320, height: 720 });
  const conversation = room.locator('.cafe-conversation');
  assert.equal(await conversation.evaluate((node) => node.scrollWidth <= node.clientWidth), true);
  assert.equal(await room.getByRole('textbox', { name: '对少女说' }).isVisible(), true);
  assert.equal(await room.getByRole('button', { name: '看全景' }).isVisible(), true);
  await room.screenshot({
    path: path.join(previewDirectory, 'story-cafe-reading-girl-narrow.png'),
  });
  await page.setViewportSize(wideViewport);
  await room.getByRole('button', { name: '出门' }).click();

  // Walk the first arc once so the reunion stage (variants, interrupt, read-ack) is active.
  await setPresence(presence('cafe-regular'));
  await remount('verify-reading-cafe-arc');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByRole('button', { name: '再坐一会儿' }).click();
  await room.getByRole('button', { name: '继续', exact: true }).click();
  await room.getByRole('button', { name: '那就再等一盏灯' }).click();
  await room.getByText('嗯。下次见面，这个位子也留给你。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await setPresence({ ...presence('cafe-regular'), slotKey: '2026-12-13:dawn' });
  await remount('verify-reading-cafe-arc');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('早啊。雨还没停，窗边的位子我刚擦过。').waitFor();
  await room.getByText('我记得你说过，再坐一会儿。今天我也想见你。').waitFor();
  assert.equal(await room.locator('.story-prop').count(), 0);
  await room.getByRole('button', { name: '出门' }).click();

  await setPresence({ ...presence('cafe-regular'), forced: true });
  await remount('verify-reading-cafe-arc');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('你来了。窗边的位子还空着，想坐一会儿吗？').waitFor();
  assert.equal(
    await room.locator('svg.story-dialogue-portrait').getAttribute('data-expression'),
    'surprised',
  );
  await room.getByRole('button', { name: '出门' }).click();

  await setPresence({
    ...presence('cafe-regular'),
    regularMapReadingOpened: true,
    hasRecentWriting: true,
  });
  await remount('verify-reading-cafe-arc');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByRole('textbox', { name: '对少女说' }).waitFor();
  assert.equal(await room.getByRole('button', { name: '再读一眼' }).count(), 0);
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
  await room.getByRole('button', { name: '继续', exact: true }).click();
  await room.getByRole('button', { name: '继续', exact: true }).click();
  await room.getByText(/上回在地图上指给你看的那页，你也翻过了呀/).waitFor();
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading-read.png') });
  await room.getByRole('button', { name: '我也写了一点' }).click();
  await room.getByText(/光开头就改了三次/).waitFor();
  await room.getByRole('button', { name: '继续', exact: true }).click();
  await room.getByText(/其实我只是想问她/).waitFor();
  await room.getByRole('button', { name: '返回交谈' }).click();
  await room.getByRole('button', { name: '再坐一会儿' }).click();
  await room.getByRole('button', { name: '继续', exact: true }).click();
  await room.getByText(/你来，我挺高兴的/).waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const narration = room.locator('.cafe-narration');
  await narration.getByText(/窗边空着，灯还亮着/).waitFor();
  assert.equal(await room.getByRole('button', { name: '读窗边的纸条' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '和少女聊聊' }).count(), 0);
  assert.equal(await room.locator('svg.story-dialogue-portrait').count(), 0);
  assert.equal(await room.getByRole('textbox').count(), 0);
  assert.equal(await room.locator('.cafe-narration button').count(), 0);
  assert.equal(
    await narration.locator('.cafe-narration-text').innerText(),
    '窗边空着，灯还亮着。她像是刚离开不久，却把说好再等一会儿的那盏灯，一直留到了打烊。',
  );
  assert.equal(await room.getByRole('button', { name: '看全景' }).isVisible(), true);
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-narration.png') });
  await room.getByRole('button', { name: '出门' }).click();

  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByRole('textbox', { name: '对少女说' }).waitFor();
  assert.equal(await room.locator('.cafe-narration').count(), 0);
  await room.getByRole('button', { name: '出门' }).click();

  await setPresence({ ...presence('cafe-regular'), item: null });
  await remount('verify-reading-cafe-empty');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  assert.equal(await recommendation.count(), 0);
  await room.getByText('这边还有个空位。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await verifyCafeJournal(page, () => remount('verify-cafe-journal'));
  await verifyCafeReply(page, () => remount('verify-cafe-reply'));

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
  const suggestions = room.getByRole('group', { name: '建议回应' });
  const playerLine = '我把故事的最后一句改了三次。\n后来还是用了第一句。';
  await enter.click();
  await input.fill(playerLine);
  await room.getByRole('button', { name: '发送', exact: true }).click();
  await transcript.getByText(/我把故事的最后一句改了三次/).waitFor();
  await transcript.getByText(/她记得这轮附带的 \d+ 句和 \d+ 条记忆。/).waitFor();
  await suggestions.getByRole('button', { name: '安静坐一会儿' }).click();
  await transcript.getByText(/你们一起听了一会儿窗外的雨/).waitFor();
  assert.equal(await suggestions.getByRole('button', { name: '安静坐一会儿' }).count(), 0);
  await suggestions.getByRole('button', { name: '再坐一会儿' }).click();
  await transcript.getByText(/窗上的水会把路灯拉得很长/).waitFor();
  await suggestions.getByRole('button', { name: '继续', exact: true }).click();
  await transcript.getByText(/以前我总等到最后一盏灯灭了才走/).waitFor();
  assert.equal(
    (await transcript.locator('.cafe-entry-player').allTextContents()).includes('你继续'),
    false,
  );
  assert.equal(await transcript.getByText(/窗上的水会把路灯拉得很长/).count(), 1);
  assert.equal(await room.getByRole('button', { name: '收起对话' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '和少女聊聊' }).count(), 0);
  assert.equal(await room.getByRole('button', { name: '管理记录' }).count(), 0);
  await input.fill('还没发出的话。');
  const scrollBefore = await transcript.evaluate((element) => element.scrollTop);
  await room.getByRole('button', { name: '看全景' }).click();
  await room.locator('.story-dialogue').waitFor({ state: 'hidden' });
  await room.getByRole('button', { name: '继续交谈' }).click();
  await room.locator('.story-dialogue').waitFor({ state: 'visible' });
  assert.equal(await input.inputValue(), '还没发出的话。');
  assert.equal(await transcript.evaluate((element) => element.scrollTop), scrollBefore);
  await input.fill('');
  await leave.click();

  await remount();
  await enter.click();
  const memory = transcript.getByText(/我记得你说过，再坐一会儿/);
  await memory.waitFor();
  await transcript.getByRole('button', { name: '查看上次来访' }).click();
  const oldVisit = transcript.locator('section').filter({ hasText: '窗上的水会把路灯拉得很长' });
  const playerRow = oldVisit.locator('.cafe-entry-row').filter({ hasText: '改了三次' });
  assert.match(await playerRow.innerText(), /改了三次。\n后来还是用了第一句/);
  assert.equal(await oldVisit.getByRole('button').count(), 0);
  assert.equal(await room.getByRole('button', { name: '管理记录' }).count(), 0);
  await leave.click();

  await remount();
  await enter.click();
  await transcript.getByRole('button', { name: '查看上次来访' }).click();
  await transcript.getByRole('button', { name: '查看更早的来访' }).click();
  assert.equal(await transcript.getByText(/我把故事的最后一句改了三次/).count(), 1);
  await leave.click();
}

async function verifyCafeReply(page: Page, remount: () => Promise<unknown>): Promise<void> {
  await remount();
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const input = room.getByRole('textbox', { name: '对少女说' });
  const transcript = room.getByRole('region', { name: '来访记录' });
  const send = room.getByRole('button', { name: '发送', exact: true });
  assert.equal(await room.getByRole('button', { name: '用思源 AI 回应' }).count(), 0);
  assert.equal(await room.getByRole('checkbox', { name: '附上少女记忆' }).count(), 0);
  assert.equal(await room.getByRole('group', { name: '确认发送给思源 AI' }).count(), 0);
  await input.fill('模拟服务不可用');
  await send.click();
  await room
    .getByRole('status')
    .getByText(/原话还留在输入框里/)
    .waitFor();
  assert.equal(await input.inputValue(), '模拟服务不可用');
  assert.equal(await transcript.getByText('模拟服务不可用').count(), 0);

  await input.fill('我想读一首诗。');
  await send.click();
  await transcript.getByText('我想读一首诗。').waitFor();
  await transcript.getByText(/她记得这轮附带的 \d+ 句和 \d+ 条记忆。/).waitFor();
  assert.equal(await input.inputValue(), '');

  await room.getByRole('button', { name: '出门' }).click();
  await remount();
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await input.fill('接着聊吧。');
  await send.click();
  await transcript.getByText('接着聊吧。').waitFor();
  await transcript.getByText(/她记得这轮附带的 \d+ 句和 \d+ 条记忆。/).waitFor();
  await room.getByRole('button', { name: '出门' }).click();
}

/**
 * Check the cafe entrance, sidebar and panorama at desktop and mobile widths.
 * Restore the viewport and motion preference before the next visit.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { type CafeFixture, openHabiticaPanel, verifyGirlPortrait } from './fixture.js';

export async function verifyCafeEntrance({
  page,
  previewDirectory,
  room,
  setPresence,
  remount,
  presence,
}: CafeFixture): Promise<void> {
  await setPresence(presence());
  await remount('verify-reading-cafe-lamp');
  const card = page.locator('.card');
  const entry = page.locator('.cafe-entry');
  assert.ok(await card.isVisible());
  assert.equal(await page.locator('.story-lamp').isVisible(), false);
  assert.equal(await entry.locator('svg.cafe-lamp-icon').count(), 1);
  assert.notEqual(
    await entry.locator('.story-lamp__glow').evaluate((glow) => getComputedStyle(glow).opacity),
    '0',
  );
  const desktopViewport = page.viewportSize();
  assert.ok(desktopViewport);
  await page.setViewportSize({ width: 320, height: 720 });
  await entry.screenshot({ path: path.join(previewDirectory, 'story-lamp-mobile.png') });
  await page.setViewportSize(desktopViewport);
  await page.getByRole('button', { name: '收起卡片' }).click();

  const lamp = page.getByRole('button', { name: '进入咖啡屋' });
  await lamp.waitFor();
  assert.equal(await lamp.locator('svg.story-lamp-icon').count(), 1);
  await page.mouse.move(0, 0);
  const lampGlow = lamp.locator('.story-lamp__glow');
  const lampTransform = (element: Element) => getComputedStyle(element).transform;
  assert.equal(await lampGlow.evaluate((glow) => getComputedStyle(glow).opacity), '0');
  assert.equal(await lamp.evaluate(lampTransform), 'none');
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
  await lamp.click();
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  assert.equal(await card.isVisible(), false);
  assert.equal(await page.locator('.story-lamp').isVisible(), false);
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
  assert.equal(await card.isVisible(), false);
  await lamp.waitFor();
}

export async function verifyCafeSidebarAndPanorama({
  page,
  previewDirectory,
  room,
  setPresence,
  remount,
  presence,
  echo,
  book,
}: CafeFixture): Promise<void> {
  await setPresence(presence());
  await remount('verify-reading-cafe-girl');
  await page.getByRole('button', { name: '去咖啡屋' }).press('Enter');
  await echo.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  assert.equal(await page.locator('.card').isVisible(), false);
  assert.equal(await page.locator('.story-lamp').isVisible(), false);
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
  await openHabiticaPanel(page);
  assert.equal(await room.isVisible(), false);
  assert.ok(await page.locator('.card').isVisible());
  assert.equal(await page.locator('.story-lamp').isVisible(), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.card').isVisible(), false);
  await page.getByRole('button', { name: '进入咖啡屋' }).waitFor();
}

export async function verifyCafeAmbience({
  page,
  room,
  setPresence,
  remount,
  presence,
}: CafeFixture): Promise<void> {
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
}

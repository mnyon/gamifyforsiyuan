import assert from 'node:assert/strict';
import path from 'node:path';
import { type CafeFixture, type ReadingCafeWindow, openHabiticaPanel } from './fixture.js';
import { activateTemporarilyHidden } from '../verify-temporary-ui.js';

export async function verifyReturnVisits({
  page,
  previewDirectory,
  room,
  setPresence,
  remount,
  presence,
  echo,
  book,
}: CafeFixture): Promise<void> {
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
  const weather = await room.locator('.story-room-scene').getAttribute('data-weather');
  assert.equal(
    await room.locator('.cafe-status-main').innerText(),
    weather === 'rain'
      ? '她合上书，正在看雨。'
      : weather === 'snow'
        ? '她在看窗外落雪。'
        : '她合上书，望向街角。',
  );
  assert.equal(await book.isVisible(), false);
  await activateTemporarilyHidden(book);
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
  await echo.getByText(/你回来了|又见面了/).waitFor();
  assert.equal(await room.locator('.cafe-status-extra').isVisible(), false);
  await room.getByRole('button', { name: '出门' }).click();
}

export async function verifyVisitWithoutReadingItem({
  page,
  room,
  remount,
}: CafeFixture): Promise<void> {
  await remount('verify-reading-cafe-empty');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  assert.equal(await room.getByRole('button', { name: '去看看这一页' }).count(), 0);
  await room.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();
}

export async function verifyDelayedVisit({
  page,
  room,
  echo,
  remount,
  presence,
  summary,
}: CafeFixture): Promise<void> {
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
  await openHabiticaPanel(page);
  assert.equal(await room.isVisible(), false);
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
}

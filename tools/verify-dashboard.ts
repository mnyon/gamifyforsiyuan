import assert from 'node:assert/strict';
import path from 'node:path';
import type { Locator, Page } from 'playwright-core';

export async function verifyDashboard(page: Page, shadow: Locator, root: string, mobile: boolean) {
  const card = shadow.locator('.card');
  const summary = shadow.locator('.flow-vitals summary');
  const detail = shadow.locator('.flow-detail');
  const mp = shadow.locator('.track.mp');
  const capture = async (suffix: string) => {
    assert.ok(await card.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await card.screenshot({
      path: path.join(
        root,
        'dist/dev/dashboard-' + (mobile ? 'mobile' : 'desktop') + suffix + '.png',
      ),
    });
  };
  await capture('');
  if (mobile) {
    const cost = await shadow.locator('.skill small').last().boundingBox();
    assert.ok(
      cost && cost.y + cost.height <= page.viewportSize()!.height,
      'Skill cost fits the first screen',
    );
  }
  assert.equal(await shadow.locator('.xp-hint').textContent(), '还差 386 升级');
  assert.equal(await shadow.locator('.mp-hint').textContent(), '已满');
  assert.equal(await mp.getAttribute('aria-valuemax'), '124');
  assert.equal(await detail.isVisible(), false);
  await summary.press('Enter');
  assert.equal(await detail.isVisible(), true);
  assert.deepEqual(await shadow.locator('.flow-counts b').allTextContents(), [
    '0 字',
    '0 字',
    '0 项',
  ]);
  await page.keyboard.press('Escape');
  assert.equal(await detail.isVisible(), false);
  assert.ok(await summary.evaluate((el) => el.matches(':focus')));
  await page.evaluate(() => {
    const { view, state, user, content, shops } = demo;
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-');
    view.host.dataset.theme = 'light';
    view.update({
      state,
      user: { ...user, stats: { ...user.stats, exp: 3059.8, mp: 49 } },
      adventure: { content, shops },
      activity: {
        source: 'shared',
        devices: 2,
        updatedAt: now.getTime(),
        days: { [today]: { inserted: 2400, deleted: 150, blocks: 14, maintenance: 2, todos: 3 } },
      },
    });
  });
  if (mobile) await summary.tap();
  else await summary.click();
  assert.deepEqual(await shadow.locator('.flow-counts b').allTextContents(), [
    '2400 字',
    '150 字',
    '3 项',
  ]);
  assert.equal(await shadow.locator('.flow-state').textContent(), '丰盈');
  assert.equal(await shadow.locator('.xp-hint').textContent(), '还差 1 升级');
  assert.equal(await mp.getAttribute('aria-valuetext'), '49 / 124，待恢复 75 MP');
  await capture('-detail');
  await summary.click();
  await page.evaluate(() => {
    const { view, state, user } = demo;
    view.update({ state, user, adventure: { content: null } });
  });
  assert.equal(await mp.getAttribute('aria-valuemax'), null);
  assert.equal(await mp.getAttribute('aria-valuenow'), null);
  assert.equal(await shadow.locator('.mp-hint').textContent(), '上限未知');
  await page.evaluate(() => {
    const { view, state, user, content, shops } = demo;
    view.host.dataset.theme = 'dark';
    view.update({ state, user, adventure: { content, shops } });
    view.card.scrollTop = 0;
  });
  assert.equal(await mp.getAttribute('role'), 'progressbar');
  assert.equal(await page.evaluate(() => demo.actions()), 0);
}

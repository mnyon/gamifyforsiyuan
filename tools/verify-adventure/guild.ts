import assert from 'node:assert/strict';
import type { AdventureFixture } from './fixture.js';
import type { GuildSnapshot } from '../../src/features/task/presentation/GuildPanel.js';

export async function verifyLocalGuild({ page, shadow }: AdventureFixture) {
  await page.evaluate(() => {
    const guild = { day: '2026-12-11', busy: false, enabled: true, localOnly: true };
    demo.view.update({ state: demo.state, adventure: { guild } });
  });
  const guildEntry = shadow.getByRole('button', { name: '冒险家协会' });
  assert.equal(await shadow.locator('.player-crest').isVisible(), false);
  assert.equal(await shadow.locator('.shop-entry').isVisible(), false);
  assert.equal(await shadow.locator('.habitica-entry').isVisible(), true);
  await guildEntry.click();
  const localGuildPanel = shadow.getByRole('region', { name: '任务委托' });
  await localGuildPanel.getByRole('button', { name: '抽取今日委托' }).waitFor();
  assert.equal(
    await localGuildPanel.getByText('从思源笔记和未完成的待办中抽取今日委托。').isVisible(),
    true,
  );
  assert.equal(
    await localGuildPanel.getByRole('group', { name: '下次抽卡的任务类型' }).isVisible(),
    false,
  );
  assert.equal(await shadow.locator('.settings').isVisible(), false);
  const history = localGuildPanel.locator('.guild-history');
  assert.equal(await history.isVisible(), false);
  const marks = localGuildPanel.getByRole('region', { name: '协会印记' });
  assert.equal(await marks.getByText('未获得', { exact: true }).count(), 3);
  assert.equal(await marks.getByText('已获得', { exact: true }).count(), 0);
  await page.evaluate(() => {
    const guild = {
      day: '2026-12-12',
      busy: false,
      enabled: true,
      localOnly: true,
      completedTypes: ['todo', 'write'] as const,
      history: [
        { type: 'write' as const },
        { type: 'todo' as const, completedAt: Date.UTC(2026, 11, 11, 12) },
      ],
    };
    demo.view.update({ state: demo.state, adventure: { guild } });
  });
  await history.getByText('近期已完成的委托', { exact: true }).click();
  assert.equal(await marks.getByText('已获得', { exact: true }).count(), 2);
  assert.match(await marks.getByRole('listitem').filter({ hasText: '未获得' }).innerText(), /整理/);
  const rows = history.getByRole('listitem');
  assert.match(await rows.nth(0).innerText(), /待办委托/);
  assert.equal(
    await rows.nth(0).locator('time').getAttribute('datetime'),
    '2026-12-11T12:00:00.000Z',
  );
  assert.equal(await rows.nth(1).innerText(), '写作委托');
  assert.ok(
    await page.evaluate(() => demo.view.card.scrollWidth - demo.view.card.clientWidth <= 1),
  );
  assert.equal(
    await localGuildPanel.getByRole('button', { name: '抽取今日委托' }).isVisible(),
    true,
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const completedGuild = await page.evaluate((): GuildSnapshot => {
    const completedAt = Date.now();
    const run: NonNullable<GuildSnapshot['run']> = {
      accountId: null,
      id: 'guild-complete-test',
      definitionId: 'todo-1',
      startedAt: completedAt - 60_000,
      observedAt: completedAt,
      objective: {
        kind: 'page-text-delta',
        pageId: 'guild-complete-page',
        direction: 'increase',
        count: 40,
        baseline: 0,
        value: 40,
      },
      rewards: [],
      editEventIds: [],
      completion: {
        accountId: null,
        taskRunId: 'guild-complete-test',
        completedAt,
        rewards: [],
      },
    };
    const round: NonNullable<GuildSnapshot['round']> = {
      id: 'guild-complete-round',
      day: '2026-12-12',
      offerIds: ['todo-1'],
      skipped: [],
      rerolled: false,
      local: true,
    };
    const base = { round, run, busy: false, enabled: true, localOnly: true };
    return { ...base, day: '2026-12-12' };
  });
  await page.evaluate((guild: GuildSnapshot) => {
    demo.view.update({ state: demo.state, adventure: { guild } });
  }, completedGuild);
  assert.equal(await localGuildPanel.locator('.guild-offer').count(), 1);
  assert.match(await localGuildPanel.locator('.guild-progress').innerText(), /任务已完成/);
  assert.equal(
    await localGuildPanel.getByText('本次委托已完成，可以继续抽取下一轮。').isVisible(),
    true,
  );
  assert.equal(
    await localGuildPanel.getByRole('button', { name: '抽取下一轮委托' }).isVisible(),
    true,
  );
  await page.waitForFunction(
    () => demo.view.root.querySelectorAll('.particles .confetti').length > 0,
  );
  await page.waitForFunction(
    () => demo.view.root.querySelectorAll('.adventure-guild .guild-offer').length === 0,
    undefined,
    { timeout: 5000 },
  );
  assert.equal(
    await localGuildPanel.getByText('从思源笔记和未完成的待办中抽取下一轮委托。').isVisible(),
    true,
  );
  assert.equal(await localGuildPanel.evaluate((panel) => panel.dataset.completed), 'true');
  assert.equal(
    await localGuildPanel.getByRole('button', { name: '抽取下一轮委托' }).isVisible(),
    true,
  );
  assert.equal(await localGuildPanel.locator('.guild-offer').count(), 0);
  await localGuildPanel.getByRole('button', { name: '返回' }).click();
  assert.equal(await guildEntry.isVisible(), true);
  assert.ok(await guildEntry.evaluate((el) => el.matches(':focus')));
  assert.equal(await localGuildPanel.isVisible(), false);
}

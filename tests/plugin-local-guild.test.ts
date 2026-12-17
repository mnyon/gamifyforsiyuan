import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProgress } from '../src/features/progress/adapters/progressSchema.js';
import { ActivityProgress } from '../src/features/progress/domain/ActivityProgress.js';
import {
  guildTaskKey,
  taskRunFor,
  type TaskRewardProgress,
} from '../src/features/task/adapters/TaskRewardQueue.js';
import { clientStub, plugin, progressStub, viewStub } from './plugin-harness.js';
import { invalidFixture } from './support.js';

test('the production panel opens on the main view without Habitica credentials', () => {
  const p = plugin(false, { document: { querySelector: () => null } });
  let opened = false;
  let localGuild = false;
  p.user = null;
  p.active = true;
  p.writerReady = true;
  p.view = viewStub({
    host: invalidFixture<HTMLDivElement>({ dataset: {} }),
    open: () => {
      opened = true;
    },
    update: ({ adventure }) => {
      localGuild = adventure?.guild?.enabled === true && adventure.guild.localOnly;
    },
    settings: () => assert.fail('The production entry opened connection settings'),
  });
  p.open();
  assert.equal(opened, true);
  assert.equal(localGuild, true);
});

test('a failed progress write does not count a guild completion as saved', async () => {
  const p = plugin(false);
  Reflect.deleteProperty(p, 'persist');
  (p.engine.state as TaskRewardProgress).guildHistory = [{ id: 'first', type: 'todo' }];
  p.progressStorage = progressStub({
    write: async () => {
      throw new Error('disk full');
    },
  });
  await assert.rejects(p.persist(), /disk full/);
  assert.equal(p.savedGuildCommissionCompleted, false);
  assert.equal(p.savedGuildHistory, undefined);
  assert.deepEqual([...p.savedGuildCompletedTypes], []);
});

const scenarios = {
  local: 'one SiYuan Todo completes a local guild commission and survives plugin restart',
  connect: 'a local guild round stays local if Habitica is connected before accepting it',
  disconnect: 'a drawn account commission can be accepted and completed without Habitica',
} as const;
for (const [scenario, title] of Object.entries(scenarios)) {
  test(title, async () => {
    const id = '20261130090000-abcdefg';
    let now = new Date(2026, 11, 11, 12).getTime();
    let done = false;
    let saved = '';
    let releaseCompletion: Promise<void> | undefined;
    let observeCompletion: (() => void) | undefined;
    const start = () => {
      const p = plugin(false, {
        structuredClone,
        Date: class extends Date {
          static override now() {
            return now;
          }
        },
        document: { querySelectorAll: () => [] },
        fetch: async (url: string, init: RequestInit) => {
          assert.equal(url, '/api/query/sql');
          const { stmt } = JSON.parse(String(init.body)) as { stmt: string };
          if (stmt.includes('has_nontext')) return Response.json({ code: 0, data: [] });
          const rows = stmt.includes(`id > '${id}'`)
            ? []
            : [
                {
                  id,
                  markdown: done ? '* [X] 测试待办' : '* [ ] 测试待办',
                  created: '20261130090000',
                },
              ];
          return Response.json({ code: 0, data: rows });
        },
      });
      Reflect.deleteProperty(p, 'persist');
      p.user = null;
      p.active = true;
      p.writerReady = true;
      p.progressStorage = progressStub({
        write: async (snapshot) => {
          const validated = parseProgress(snapshot);
          if (taskRunFor(validated, guildTaskKey)?.completion && releaseCompletion) {
            observeCompletion?.();
            await releaseCompletion;
          }
          saved = JSON.stringify(validated);
        },
      });
      p.engine = p.makeEngine(saved ? JSON.parse(saved) : null);
      p.activity = new ActivityProgress(p.engine.state);
      p.view = viewStub({ completeTodo: () => {} });
      p.scheduleScan = () => {};
      p.report = (error) => assert.fail(String(error));
      return p;
    };

    let p = start();
    const remoteRound = scenario === 'disconnect';
    if (remoteRound) {
      const state = p.engine.state as TaskRewardProgress;
      state.account = 'fictional-account';
      state.guildPreferences = { write: false, tidy: false };
      p.client = clientStub({});
    } else {
      assert.equal(p.client, null);
    }
    await p.guildFlow.guildCommand({ kind: 'draw' });
    const { guildRound: round } = parseProgress(JSON.parse(saved));
    assert.ok(round);
    assert.equal(round.local === true, !remoteRound);
    assert.equal(round.offerIds.length, 1);
    assert.equal(round.cards?.[0].type, 'todo');
    assert.equal(round.cards?.[0].rewards?.length ?? 0, remoteRound ? 1 : 0);

    if (scenario === 'connect') {
      p.engine.state.account = 'fictional-account';
      p.client = clientStub({});
    }
    if (remoteRound) p.client = null;
    await p.guildFlow.guildCommand({
      kind: 'choose',
      roundId: round.id,
      offerId: round.offerIds[0],
    });
    const accepted = parseProgress(JSON.parse(saved));
    const acceptedRun = taskRunFor(accepted, guildTaskKey);
    assert.ok(acceptedRun);
    assert.equal(acceptedRun.accountId, remoteRound ? 'fictional-account' : null);
    assert.equal(acceptedRun.rewards.length, remoteRound ? 1 : 0);
    await p.scan(); // Observe the open Todo after acceptance.
    now += 100;
    done = true;
    await p.scan();
    const pending = parseProgress(JSON.parse(saved));
    assert.equal(taskRunFor(pending, guildTaskKey)?.pendingTodos?.length, 1);
    assert.equal(taskRunFor(pending, guildTaskKey)?.completion, undefined);
    assert.equal(p.savedGuildCommissionCompleted, false);

    p = start();
    assert.equal(p.client, null);
    now += 59_999;
    await p.scan();
    assert.equal(taskRunFor(parseProgress(JSON.parse(saved)), guildTaskKey)?.completion, undefined);
    now++;
    let release!: () => void;
    releaseCompletion = new Promise<void>((resolve) => {
      release = resolve;
    });
    const writing = new Promise<void>((resolve) => {
      observeCompletion = resolve;
    });
    const scan = p.scan();
    await Promise.race([writing, scan]);
    try {
      assert.ok(taskRunFor(p.engine.state as TaskRewardProgress, guildTaskKey)?.completion);
      assert.equal(p.savedGuildCommissionCompleted, false);
      assert.equal(Boolean(p.savedGuildHistory?.length), false);
      assert.deepEqual([...p.savedGuildCompletedTypes], []);
    } finally {
      release();
    }
    await scan;
    assert.equal(p.savedGuildCommissionCompleted, true);
    const completed = parseProgress(JSON.parse(saved));
    assert.equal(taskRunFor(completed, guildTaskKey)?.completion?.completedAt, now);
    assert.equal(completed.guildHistory?.[0].type, 'todo');
    assert.equal(completed.guildHistory?.[0].completedAt, now);
    assert.equal(p.savedGuildHistory?.[0].completedAt, now);
    assert.deepEqual(completed.guildCompletedTypes, ['todo']);
    assert.equal(completed.taskRewards?.completedRuns.length ?? 0, remoteRound ? 1 : 0);
    const commissionRewards = completed.rewards.filter(
      (reward) => reward.kind === 'task-completion',
    );
    assert.deepEqual(
      commissionRewards.map((reward) => reward.status),
      remoteRound ? ['queued'] : [],
    );

    p = start();
    assert.equal(p.savedGuildCommissionCompleted, true);
    assert.deepEqual(p.savedGuildHistory, completed.guildHistory);
    assert.deepEqual([...p.savedGuildCompletedTypes], ['todo']);
    assert.equal(
      taskRunFor(parseProgress(p.engine.state), guildTaskKey)?.completion?.completedAt,
      now,
    );
    const beforeReplay = saved;
    now++;
    await p.scan();
    assert.equal(saved, beforeReplay);
    if (scenario === 'local') {
      done = false;
      await p.guildFlow.guildCommand({ kind: 'draw' });
      const nextRound = parseProgress(JSON.parse(saved));
      assert.notEqual(nextRound.guildRound?.id, round.id);
      assert.equal(nextRound.guildRound?.day, round.day);
      assert.equal(taskRunFor(nextRound, guildTaskKey), undefined);
      assert.deepEqual(nextRound.guildHistory, completed.guildHistory);
      assert.deepEqual(start().savedGuildHistory, completed.guildHistory);
    }
  });
}

for (const type of ['write', 'tidy'] as const) {
  test(`a local ${type} card completes on the chosen SiYuan page and survives restart without rewards`, async () => {
    const pageId = '20261211090000-abcdefg';
    const initialCount = type === 'write' ? 75 : 450;
    const direction = type === 'write' ? 'increase' : 'decrease';
    const sign = type === 'write' ? 1 : -1;
    let characterCount = initialCount;
    let pageExists = true;
    let now = new Date(2026, 11, 11, 12).getTime();
    let saved = '';
    const start = () => {
      const p = plugin(false, {
        structuredClone,
        Date: class extends Date {
          static override now() {
            return now;
          }
        },
        document: { querySelectorAll: () => [] },
        fetch: async (url: string, init: RequestInit) => {
          assert.equal(url, '/api/query/sql');
          const { stmt } = JSON.parse(String(init.body)) as { stmt: string };
          const stats = { block_count: 1, character_count: characterCount };
          if (stmt.includes('has_nontext'))
            return Response.json({
              code: 0,
              data: [
                {
                  ...stats,
                  id: pageId,
                  content: '初稿',
                  hpath: '/初稿',
                  box: 'book',
                  updated: '20261211090000',
                  has_nontext: 0,
                },
              ],
            });
          if (stmt.includes('HAVING EXISTS')) {
            assert.ok(stmt.includes(pageId));
            return Response.json({ code: 0, data: pageExists ? [stats] : [] });
          }
          assert.match(stmt, /subtype = 't'/);
          return Response.json({ code: 0, data: [] });
        },
      });
      Reflect.deleteProperty(p, 'persist');
      p.active = p.writerReady = true;
      p.progressStorage = progressStub({
        write: async (snapshot) => {
          saved = JSON.stringify(parseProgress(snapshot));
        },
      });
      p.engine = p.makeEngine(saved ? JSON.parse(saved) : null);
      p.activity = new ActivityProgress(p.engine.state);
      p.report = (error) => assert.fail(String(error));
      return p;
    };
    let p = start();
    await p.guildFlow.guildCommand({ kind: 'draw' });
    const round = parseProgress(JSON.parse(saved)).guildRound;
    assert.ok(round?.local);
    assert.equal(round.offerIds.length, type === 'write' ? 1 : 2);
    const cardIndex = round.cards?.findIndex((card) => card.type === type) ?? -1;
    assert.ok(cardIndex >= 0);
    assert.equal(round.cards?.[cardIndex].page?.id, pageId);
    const choose = {
      kind: 'choose',
      roundId: round.id,
      offerId: round.offerIds[cardIndex],
    } as const;
    characterCount += sign * 10; // Edits before claiming are included in the baseline.
    const baseline = characterCount;
    await p.guildFlow.guildCommand(choose);
    const run = taskRunFor(parseProgress(JSON.parse(saved)), guildTaskKey);
    assert.deepEqual(run?.objective, {
      kind: 'page-text-delta',
      pageId,
      direction,
      baseline,
      count: 40,
      value: 0,
    });
    for (const change of [
      { pageId: 'another-page' },
      { direction: type === 'write' ? 'decrease' : 'increase' },
      { count: 41 },
    ]) {
      const document = JSON.parse(saved);
      assert.throws(
        () =>
          parseProgress({
            ...document,
            taskRuns: {
              ...document.taskRuns,
              [guildTaskKey]: { ...run, objective: { ...run?.objective, ...change } },
            },
          }),
        /guildRound.taskRun/,
      );
    }
    characterCount = baseline + sign * 39;
    now++;
    await p.scan();
    assert.equal(taskRunFor(parseProgress(JSON.parse(saved)), guildTaskKey)?.completion, undefined);
    if (type === 'tidy') {
      pageExists = false;
      now++;
      await p.scan();
      const missing = taskRunFor(parseProgress(JSON.parse(saved)), guildTaskKey);
      assert.equal(missing?.completion, undefined);
      assert.ok(missing?.objective.kind === 'page-text-delta');
      assert.equal(missing.objective.value, 0);
      pageExists = true;
    }
    p = start();
    characterCount = baseline + sign * 40;
    now++;
    await p.scan();
    const completed = parseProgress(JSON.parse(saved));
    assert.equal(taskRunFor(completed, guildTaskKey)?.accountId, null);
    assert.equal(taskRunFor(completed, guildTaskKey)?.completion?.completedAt, now);
    assert.deepEqual(taskRunFor(completed, guildTaskKey)?.rewards, []);
    assert.equal(completed.taskRewards, undefined);
    assert.deepEqual(completed.rewards, []);
    assert.equal(start().savedGuildHistory?.[0].type, type);
    assert.deepEqual([...start().savedGuildCompletedTypes], [type]);
  });
}

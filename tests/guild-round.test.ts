import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canDrawGuildRound,
  validateGuildRound,
} from '../src/features/task/application/guildRound.ts';
import { prepareGuildCommand } from '../src/features/task/application/guildCommands.ts';
import { applyTaskObservation } from '../src/features/task/domain/objectives.ts';
import { parseProgress } from '../src/features/progress/adapters/progressSchema.ts';
import { newProgress } from '../src/features/progress/domain/TodoProgress.ts';
import { stageTaskUpdate } from '../src/features/task/adapters/TaskRewardQueue.ts';

function fixture() {
  let next = 0;
  const source = {
    async findTodos() {
      return [];
    },
    async findBlocks() {
      return [];
    },
    async findPages() {
      return [];
    },
    async getPageTextStats() {
      return null;
    },
  };
  const context = {
    accountId: 'player',
    day: '2026-12-03',
    id: () => `id-${++next}`,
    now: () => 100,
    random: () => 0,
  };
  return { source, context };
}

test('abandonment retains the round and skips one card; reroll is free once and survives reload', async () => {
  const { source, context } = fixture();
  const { round } = await prepareGuildCommand(source, {}, { kind: 'draw' }, context);
  assert.deepEqual(round.offerIds, ['todo-1', 'write-120', 'tidy-40']);
  await assert.rejects(
    prepareGuildCommand(
      source,
      { round },
      { kind: 'choose', roundId: round.id, offerId: 'todo-1' },
      context,
    ),
    /待办不足/,
  );
  const active = await prepareGuildCommand(
    source,
    { round },
    { kind: 'choose', roundId: round.id, offerId: 'write-120' },
    context,
  );
  const state = parseProgress(
    JSON.parse(
      JSON.stringify({
        ...newProgress(),
        account: context.accountId,
        guildRound: active.round,
        taskRun: active.run,
      }),
    ),
  );
  assert.ok(state.taskRun);
  const abandoned = await prepareGuildCommand(
    source,
    { round: state.guildRound, run: state.taskRun },
    { kind: 'abandon', runId: state.taskRun.id },
    context,
  );
  assert.deepEqual(abandoned.round, { ...round, skipped: ['write-120'] });
  assert.equal(abandoned.run, undefined);
  await assert.rejects(
    prepareGuildCommand(
      source,
      abandoned,
      { kind: 'choose', roundId: round.id, offerId: 'write-120' },
      context,
    ),
    /不可领取/,
  );
  const rerolled = await prepareGuildCommand(
    source,
    abandoned,
    { kind: 'reroll', roundId: round.id },
    context,
  );
  assert.deepEqual(rerolled.round.offerIds, ['todo-2', 'write-160', 'tidy-60']);
  const restored = JSON.parse(JSON.stringify(rerolled.round));
  validateGuildRound(restored);
  await assert.rejects(
    prepareGuildCommand(
      source,
      { round: restored },
      { kind: 'reroll', roundId: restored.id },
      context,
    ),
    /已用完/,
  );
  assert.equal(canDrawGuildRound(context.day, restored), false);
  assert.equal(canDrawGuildRound('2026-12-04', restored), true);
  assert.equal(canDrawGuildRound('2026-12-04', round, active.run), false);
});

test('a workspace edit can complete a claimed task and activate its bonus in the saved progress', async () => {
  const { source, context } = fixture();
  const { round } = await prepareGuildCommand(source, {}, { kind: 'draw' }, context);
  const { run } = await prepareGuildCommand(
    source,
    { round },
    { kind: 'choose', roundId: round.id, offerId: 'write-120' },
    context,
  );
  assert.ok(run);
  const completed = applyTaskObservation(run, {
    kind: 'text-edit',
    id: 'edit',
    blockId: 'block',
    at: 101,
    inserted: 120,
    deleted: 0,
  });
  const next = stageTaskUpdate(
    { ...newProgress(), account: context.accountId, guildRound: round, taskRun: run },
    { run: completed },
  );
  const restored = parseProgress(JSON.parse(JSON.stringify(next)));
  assert.equal(restored.taskRun?.completion?.completedAt, 101);
  assert.equal(restored.taskRewards?.effects[0].remaining, 3);
  assert.equal(restored.rewards.length, 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProgress } from '../src/features/progress/adapters/progressSchema.js';
import { ProgressWriter } from '../src/features/progress/application/persistence.js';
import { reconcileRewards } from '../src/features/progress/application/reconcileRewards.js';
import { settleRewards } from '../src/features/progress/application/settleRewards.js';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';
import type { Reward, RewardKind } from '../src/features/progress/domain/types.js';
import {
  guildTaskKey,
  saveTaskUpdate,
  stageTaskRewards,
} from '../src/features/task/adapters/TaskRewardQueue.js';
import type { TaskRewardProgress } from '../src/features/task/adapters/TaskRewardQueue.js';
import type { TaskCompletion } from '../src/features/task/domain/rewards.js';
import { applyTaskObservation, type TaskRun } from '../src/features/task/domain/objectives.js';

const accountId = 'player';
const completion: TaskCompletion = {
  accountId,
  taskRunId: 'run',
  completedAt: 100,
  rewards: [
    { kind: 'habitica-score', count: 1 },
    {
      kind: 'timed-bonus-score',
      appliesTo: ['text-edit', 'todo-complete'],
      durationMs: 30,
      maxBonusScores: 2,
    },
    { kind: 'timed-bonus-score', appliesTo: ['text-edit'], durationMs: 20, maxBonusScores: 1 },
  ],
};

function activity(id: string, created: number, kind?: RewardKind): Reward {
  return { id, created, kind, status: 'queued', count: 1, sources: ['note'] };
}

test('task completion and its Habitica reward survive a single saved snapshot and replay', async () => {
  const active: TaskRun = {
    id: 'run',
    accountId,
    definitionId: 'todo',
    startedAt: 90,
    observedAt: 90,
    objective: {
      kind: 'complete-todos',
      by: 'block',
      candidateIds: ['todo'],
      count: 1,
      matchedIds: [],
    },
    editEventIds: [],
    rewards: completion.rewards,
  };
  const state = { ...newProgress(), account: accountId, taskRun: active };
  const run = applyTaskObservation(active, {
    kind: 'todo-change',
    at: 100,
    blockId: 'todo',
    before: 'open',
    after: 'done',
  });
  const snapshots: TaskRewardProgress[] = [];
  const writer = new ProgressWriter({
    async write(snapshot) {
      snapshots.push(parseProgress(snapshot));
    },
  });
  const failed = new ProgressWriter({
    async write() {
      throw new Error('disk offline');
    },
  });
  await assert.rejects(saveTaskUpdate(failed, state, { key: guildTaskKey, run }), /disk offline/);
  assert.equal(state.taskRun.completion, undefined);
  assert.deepEqual(state.rewards, []);
  await saveTaskUpdate(writer, state, { key: guildTaskKey, run });
  assert.equal(snapshots.length, 1);
  const restarted = snapshots[0];
  assert.equal(restarted.taskRuns?.[guildTaskKey]?.completion?.completedAt, 100);
  assert.deepEqual(
    restarted.rewards.map((reward) => reward.id),
    ['task-completion:run'],
  );
  assert.equal(restarted.taskRewards?.effects.length, 2);
  assert.throws(() => parseProgress({ ...restarted, taskRewards: undefined }), /taskRun/);
  const replayed = await saveTaskUpdate(writer, restarted, { key: guildTaskKey, run });
  assert.deepEqual(replayed.rewards, restarted.rewards);
  assert.deepEqual(replayed.taskRewards, restarted.taskRewards);
  await assert.rejects(
    saveTaskUpdate(writer, restarted, { key: guildTaskKey, run: active }),
    /任务进度已变更/,
  );
});

test('completion and activity rewards are staged once with time windows, order and caps', () => {
  const initial = { ...newProgress(), account: accountId, rewards: [activity('trigger', 100)] };
  let state = stageTaskRewards(initial, { accountId, completion, activityRewardIds: ['trigger'] });
  assert.deepEqual(
    initial.rewards.map((reward) => reward.id),
    ['trigger'],
  );
  assert.equal(state.rewards.filter((reward) => reward.kind === 'task-bonus').length, 0);
  state = parseProgress(JSON.parse(JSON.stringify(state)));
  state.rewards.push(
    activity('edit', 100, 'editing'),
    activity('maintenance', 119, 'maintenance'),
    activity('todo', 129),
    activity('capped', 129),
    activity('expired', 130),
  );
  state = stageTaskRewards(state, {
    accountId,
    completion,
    activityRewardIds: ['trigger', 'edit', 'maintenance', 'todo', 'capped', 'expired', 'todo'],
  });
  assert.deepEqual(
    state.rewards.filter((reward) => reward.kind?.startsWith('task-')).map((reward) => reward.id),
    ['task-completion:run', 'task-bonus:edit', 'task-bonus:maintenance', 'task-bonus:todo'],
  );
  assert.deepEqual(
    state.taskRewards?.effects.map((effect) => effect.remaining),
    [0, 0],
  );
  assert.throws(() => stageTaskRewards(state, { accountId: 'different', completion }), /账号/);
  assert.throws(
    () => stageTaskRewards(state, { accountId, activityRewardIds: ['task-bonus:edit'] }),
    /刚入队/,
  );
  assert.throws(
    () =>
      parseProgress({
        ...state,
        taskRewards: { ...state.taskRewards, completedRuns: ['run', 'run'] },
      }),
    /taskRewards/,
  );
});

test('a timed bonus can apply to Todo only and failed staging leaves the original snapshot intact', () => {
  const state = stageTaskRewards(
    { ...newProgress(), account: accountId },
    {
      accountId,
      completion: {
        ...completion,
        rewards: [
          {
            kind: 'timed-bonus-score',
            durationMs: 30,
            appliesTo: ['todo-complete'],
            maxBonusScores: 2,
          },
        ],
      },
    },
  );
  state.rewards.push(
    activity('edit', 101, 'editing'),
    activity('todo', 102),
    activity('expired', 130),
  );
  assert.throws(
    () => stageTaskRewards(state, { accountId, activityRewardIds: ['todo', 'missing'] }),
    /刚入队/,
  );
  assert.equal(state.taskRewards?.effects[0].remaining, 2);
  const staged = stageTaskRewards(state, {
    accountId,
    activityRewardIds: ['edit', 'todo', 'expired'],
  });
  assert.deepEqual(
    staged.rewards.map((reward) => reward.id),
    ['edit', 'todo', 'expired', 'task-bonus:todo'],
  );
});

test('an ambiguous extra Habitica score pauses settlement and reconciles without repeating either score', async () => {
  const initial = stageTaskRewards(
    { ...newProgress(), account: accountId, alias: 'habit' },
    {
      accountId,
      completion: { ...completion, rewards: [completion.rewards[1]] },
    },
  );
  initial.rewards.push(activity('todo', 101));
  const state = stageTaskRewards(initial, { accountId, activityRewardIds: ['todo'] });
  let saved: TaskRewardProgress = state;
  let scores = 0;
  const gateway = {
    async readTask() {
      return { type: 'habit', priority: 0.1, up: true, counterUp: scores };
    },
    async readPlayer() {
      return { stats: { gp: scores } };
    },
    async score() {
      assert.equal(saved.rewards[scores].status, 'sending');
      scores++;
      if (scores === 2) throw Object.assign(new Error('timeout'), { uncertain: true });
      return { gp: scores };
    },
  };
  const ports = {
    state,
    gateway,
    now: () => 500,
    shouldStop: () => false,
    onSettled() {},
    async save() {
      saved = parseProgress(JSON.parse(JSON.stringify(state)));
    },
  };
  await assert.rejects(settleRewards(ports), /timeout/);
  assert.deepEqual(
    saved.rewards.map((reward) => reward.status),
    ['sent', 'uncertain'],
  );
  const restored = { ...ports, state: saved, async save() {} };
  await settleRewards(restored);
  await reconcileRewards({
    ...restored,
    requestRetry: false,
    confirmRetry: () => false,
    onMessage() {},
    onRetryQueued() {},
  });
  assert.deepEqual(
    restored.state.rewards.map((reward) => reward.status),
    ['sent', 'sent'],
  );
  assert.equal(restored.state.total, 2);
  assert.equal(scores, 2);
});

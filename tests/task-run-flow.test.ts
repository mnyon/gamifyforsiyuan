import assert from 'node:assert/strict';
import test from 'node:test';
import { newProgress, TodoProgress } from '../src/features/progress/domain/TodoProgress.js';
import {
  stageTaskUpdate,
  type TaskRewardProgress,
} from '../src/features/task/adapters/TaskRewardQueue.js';
import type { TaskRun } from '../src/features/task/domain/objectives.js';
import { TaskRunFlow } from '../src/plugin/taskRunFlow.js';
import { invalidFixture } from './support.js';

function run(overrides: Partial<TaskRun>): TaskRun {
  return {
    accountId: null,
    id: 'run',
    definitionId: 'note-task:first',
    startedAt: 100,
    observedAt: 100,
    objective: {
      kind: 'page-block-delta',
      pageId: 'note-page',
      direction: 'decrease',
      count: 1,
      baseline: 3,
      value: 0,
    },
    rewards: [],
    editEventIds: [],
    ...overrides,
  };
}

test('one page observation advances every matching task source', () => {
  const note = run({});
  const guild = run({
    id: 'guild-run',
    definitionId: 'guild-task',
    objective: {
      kind: 'page-text-delta',
      pageId: 'guild-page',
      direction: 'decrease',
      count: 10,
      baseline: 100,
      value: 0,
    },
  });
  const state = stageTaskUpdate(
    stageTaskUpdate(newProgress() as TaskRewardProgress, { key: 'guild', run: guild }),
    { key: 'note-task:first', run: note },
  );
  const flow = new TaskRunFlow(
    { testMode: false, engine: new TodoProgress(state) },
    invalidFixture({}),
  );
  flow.recordEvidence(
    [
      {
        kind: 'page-stats',
        at: 101,
        stats: new Map([
          ['note-page', { characters: 90, blocks: 2 }],
          ['guild-page', { characters: 95, blocks: 4 }],
        ]),
      },
    ],
    0,
  );
  assert.equal(state.taskRuns?.['note-task:first']?.completion?.completedAt, 101);
  assert.equal(state.taskRuns?.guild?.objective.kind, 'page-text-delta');
  assert.equal(
    state.taskRuns?.guild?.objective.kind === 'page-text-delta' &&
      state.taskRuns.guild.objective.value,
    5,
  );
});

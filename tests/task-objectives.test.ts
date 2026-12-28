import assert from 'node:assert/strict';
import test from 'node:test';
import { refreshTaskText, startTask } from '../src/features/task/application/runTask.js';
import { applyTaskObservation } from '../src/features/task/domain/objectives.js';
import type { Objective, TaskRun } from '../src/features/task/domain/objectives.js';
import type { BlockRef, PageRef, TaskScope, TodoItem } from '../src/features/task/domain/types.js';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';
import { stageTaskUpdate } from '../src/features/task/adapters/TaskRewardQueue.js';
import { parseProgress } from '../src/features/progress/adapters/progressSchema.js';

const block: BlockRef = {
  id: 'todo',
  parentId: null,
  rootId: 'page',
  type: null,
  subtype: null,
  markdown: null,
  content: null,
  created: null,
  updated: null,
};
const page: PageRef = { id: 'page', title: null, path: null, notebookId: null };
const rewards = [{ kind: 'habitica-score', count: 1 }] as const;
const start = { accountId: 'player', id: 'run-1', startedAt: 100 };

function fixture() {
  let count = 100;
  let blocks = 1;
  const textReads: string[] = [];
  const todoScopes: Array<TaskScope | undefined> = [];
  const source = {
    async findTodos(scope?: TaskScope): Promise<TodoItem[]> {
      todoScopes.push(scope);
      return [
        { ...block, status: 'open', text: 'todo' },
        { ...block, status: 'open', text: 'duplicate' },
        { ...block, id: 'old', status: 'done', text: 'old' },
      ];
    },
    async findBlocks() {
      return [block];
    },
    async findPages() {
      return [page];
    },
    async getPageTextStats(id: string) {
      textReads.push(id);
      return { blockCount: blocks, characterCount: count };
    },
  };
  return {
    source,
    todoScopes,
    textReads,
    setCount(value: number) {
      count = value;
    },
    setBlocks(value: number) {
      blocks = value;
    },
  };
}

const todo = {
  kind: 'complete-todos',
  target: { kind: 'todos', scope: { order: 'oldest', limit: 10 } },
  count: 1,
} as const;
const inserted = {
  kind: 'change-characters',
  target: { kind: 'pages' },
  metric: 'inserted',
  count: 5,
} as const;
const completion = {
  kind: 'todo-change',
  at: 105,
  blockId: 'todo',
  before: 'open',
  after: 'done',
} as const;
const edit = {
  kind: 'text-edit',
  at: 103,
  id: 'edit-1',
  pageId: 'page',
  blockId: 'new-block',
  inserted: 3,
  deleted: 2,
} as const;

test('nested objectives freeze scope, accept new blocks on candidate pages and deduplicate replay', async () => {
  const { source, todoScopes } = fixture();
  let run = await startTask(
    source,
    {
      id: 'mixed',
      rewards,
      objective: {
        kind: 'all',
        items: [
          todo,
          {
            kind: 'any',
            items: [inserted, { kind: 'edit-blocks', target: { kind: 'blocks' }, count: 2 }],
          },
        ],
      },
    },
    start,
  );
  assert.ok(run);
  assert.deepEqual(todoScopes, [{ status: 'open', order: 'oldest', limit: 10 }]);
  run = applyTaskObservation(run, { ...edit, at: 99 });
  assert.deepEqual(run.editEventIds, []);
  run = applyTaskObservation(run, { ...edit, pageId: 'outside' });
  run = applyTaskObservation(run, edit);
  run = JSON.parse(JSON.stringify(run)) as TaskRun;
  assert.equal(applyTaskObservation(run, { ...edit, at: 104 }), run);
  run = applyTaskObservation(run, { ...completion, blockId: 'old' });
  run = applyTaskObservation(run, { ...completion, before: 'unknown' });
  assert.equal(run.completion, undefined);
  run = applyTaskObservation(run, completion);
  assert.equal(run.completion, undefined);
  run = applyTaskObservation(run, { ...edit, at: 106, id: 'edit-2' });
  assert.deepEqual(run.completion, {
    accountId: 'player',
    taskRunId: 'run-1',
    completedAt: 106,
    rewards,
  });
  assert.equal(applyTaskObservation(run, { ...completion, at: 110 }), run);
});

test('unavailable mandatory candidates return null and invalid definitions fail before reading', async () => {
  const { source } = fixture();
  const objective: Objective = { ...todo, count: 2 };
  assert.equal(await startTask(source, { id: 'unavailable', objective, rewards }, start), null);
  await assert.rejects(
    startTask(source, { id: 'bad', objective: { ...todo, count: 0 }, rewards }, start),
    /数量/,
  );
  await assert.rejects(
    startTask(
      source,
      {
        id: 'bad',
        objective,
        rewards: [
          { kind: 'timed-bonus-score', appliesTo: ['text-edit'], durationMs: 0, maxBonusScores: 1 },
        ],
      },
      start,
    ),
    /奖励配置/,
  );
});

test('edit thresholds count distinct blocks and page delta follows a shared page snapshot', async () => {
  const { source, setCount, textReads } = fixture();
  let run = await startTask(
    source,
    {
      id: 'mixed',
      rewards,
      objective: {
        kind: 'all',
        items: [
          { kind: 'edit-blocks', target: { kind: 'pages' }, count: 2 },
          { kind: 'page-text-delta', pageId: 'page', direction: 'decrease', count: 10 },
          { kind: 'page-text-delta', pageId: 'page', direction: 'decrease', count: 8 },
        ],
      },
    },
    start,
  );
  assert.ok(run);
  assert.deepEqual(textReads, ['page']);
  setCount(88);
  run = await refreshTaskText(source, run, 101);
  assert.deepEqual(textReads, ['page', 'page']);
  run = applyTaskObservation(run, edit);
  run = applyTaskObservation(run, { ...edit, id: 'edit-2', at: 104 });
  assert.equal(run.completion, undefined);
  setCount(96);
  run = await refreshTaskText(source, run, 105);
  run = applyTaskObservation(run, { ...edit, id: 'edit-3', blockId: 'another-block', at: 106 });
  assert.equal(run.completion, undefined);
  setCount(90);
  const stale = await refreshTaskText(source, run, 104);
  assert.equal(stale, run);
  run = await refreshTaskText(source, run, 107);
  assert.equal(run.completion?.completedAt, 107);
});

test('a missing page cannot start or complete a page text objective', async () => {
  let present = true;
  let characterCount = 100;
  const { source } = fixture();
  const notes = {
    ...source,
    async getPageTextStats() {
      return present ? { blockCount: 1, characterCount } : null;
    },
  };
  const definition = {
    id: 'clear-page',
    rewards,
    objective: { kind: 'page-text-delta', pageId: 'page', direction: 'decrease', count: 100 },
  } as const;
  const run = await startTask(notes, definition, start);
  assert.ok(run);
  present = false;
  const missing = await refreshTaskText(notes, run, 101);
  assert.equal(missing.completion, undefined);
  assert.equal(await startTask(notes, definition, start), null);
  present = true;
  characterCount = 0;
  assert.equal((await refreshTaskText(notes, missing, 102)).completion?.completedAt, 102);
});

test('page block delta completes only when the requested blocks disappear', async () => {
  const { source, setBlocks } = fixture();
  setBlocks(3);
  let run = await startTask(
    source,
    {
      id: 'remove-block',
      rewards: [],
      objective: {
        kind: 'page-block-delta',
        pageId: 'page',
        direction: 'decrease',
        count: 1,
      },
    },
    { accountId: null, id: 'run-block', startedAt: 100 },
  );
  assert.ok(run);
  assert.deepEqual(run.objective, {
    kind: 'page-block-delta',
    pageId: 'page',
    direction: 'decrease',
    count: 1,
    baseline: 3,
    value: 0,
  });
  setBlocks(2);
  run = await refreshTaskText(source, run, 101);
  assert.equal(run.objective.kind === 'page-block-delta' && run.objective.value, 1);
  assert.equal(run.completion?.completedAt, 101);
  assert.deepEqual(run.completion?.rewards, []);
});

test('task runs from different sources coexist in one progress document', () => {
  const base = {
    ...newProgress(),
    account: 'player',
  };
  const guild: TaskRun = {
    accountId: 'player',
    id: 'guild-run',
    definitionId: 'guild-task',
    startedAt: 100,
    observedAt: 100,
    objective: {
      kind: 'change-characters',
      candidateIds: [],
      by: 'workspace',
      count: 10,
      metric: 'inserted',
      value: 0,
    },
    rewards: [{ kind: 'habitica-score', count: 1 }],
    editEventIds: [],
  };
  const note: TaskRun = {
    accountId: null,
    id: 'note-run',
    definitionId: 'note-task:first',
    startedAt: 101,
    observedAt: 101,
    objective: {
      kind: 'page-block-delta',
      pageId: 'page',
      direction: 'decrease',
      count: 1,
      baseline: 3,
      value: 0,
    },
    rewards: [],
    editEventIds: [],
  };
  const next = stageTaskUpdate(stageTaskUpdate(base, { key: 'guild', run: guild }), {
    key: 'note-task:first',
    run: note,
  });
  assert.equal(next.taskRuns?.guild?.id, 'guild-run');
  assert.equal(next.taskRuns?.['note-task:first']?.id, 'note-run');
  assert.equal(next.taskRun, undefined);
  const restored = parseProgress(JSON.parse(JSON.stringify(next)));
  assert.equal(restored.taskRuns?.['note-task:first']?.id, 'note-run');
  assert.throws(() => parseProgress({ ...base, taskRuns: { 'story:retired': note } }), /taskRuns/);
});

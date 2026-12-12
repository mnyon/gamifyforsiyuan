import assert from 'node:assert/strict';
import test from 'node:test';
import { newProgress, TodoProgress } from '../src/features/progress/domain/TodoProgress.js';
import type { TaskRewardProgress } from '../src/features/task/adapters/TaskRewardQueue.js';
import type { TaskSource } from '../src/features/task/application/ports.js';
import { StoryTaskFlow, type StoryTaskHost } from '../src/plugin/storyTaskFlow.js';
import { invalidFixture } from './support.js';

function fixture(blocks = 3, characters = 120) {
  let blockCount = blocks;
  let characterCount = characters;
  const state = newProgress() as TaskRewardProgress;
  let saves = 0;
  const host: StoryTaskHost = {
    disposed: false,
    storageFailed: false,
    switchingMode: false,
    active: true,
    writerReady: true,
    engine: new TodoProgress(state),
    async persist() {
      saves++;
    },
    render() {},
  };
  const source = invalidFixture<TaskSource>({
    async getPageTextStats() {
      return { blockCount, characterCount };
    },
  });
  return {
    flow: new StoryTaskFlow(host, source),
    state,
    saves: () => saves,
    setBlocks(value: number) {
      blockCount = value;
    },
    setCharacters(value: number) {
      characterCount = value;
    },
  };
}

test('story deletion tasks use the shared block objective and complete after a block disappears', async () => {
  const { flow, state, saves, setBlocks } = fixture(3);
  await flow.start({
    key: 'story:trail-partner:first',
    pageId: 'page',
    task: { kind: 'remove-blocks', count: 1 },
  });
  const run = state.taskRuns?.['story:trail-partner:first'];
  assert.ok(run);
  assert.deepEqual(run.objective, {
    kind: 'page-block-delta',
    pageId: 'page',
    direction: 'decrease',
    count: 1,
    baseline: 3,
    value: 0,
  });
  assert.deepEqual(flow.status('story:trail-partner:first'), {
    current: 0,
    target: 1,
    completed: false,
  });
  setBlocks(2);
  assert.deepEqual(await flow.refresh('story:trail-partner:first'), {
    current: 1,
    target: 1,
    completed: true,
  });
  assert.equal(saves(), 2);
});

test('story text tasks are cancellable and remain independent from guild runs', async () => {
  const { flow, state } = fixture(2, 400);
  await flow.start({
    key: 'story:map-visitor:first',
    pageId: 'page',
    task: { kind: 'reduce-text', count: 40 },
  });
  assert.equal(state.taskRuns?.['story:map-visitor:first']?.accountId, null);
  assert.deepEqual(flow.status('story:map-visitor:first'), {
    current: 0,
    target: 40,
    completed: false,
  });
  await flow.cancel('story:map-visitor:first');
  assert.equal(state.taskRuns?.['story:map-visitor:first'], undefined);
  assert.equal(flow.status('story:map-visitor:first'), undefined);
});

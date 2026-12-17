import test from 'node:test';
import assert from 'node:assert/strict';
import { retireStoryTaskRuns } from '../src/features/task/application/retireStoryTaskRuns.js';
import { parseProgress } from '../src/features/progress/adapters/progressSchema.js';
import { newProgress } from '../src/features/progress/domain/TodoProgress.js';

test('retired story task runs are removed without touching guild runs', () => {
  const state = {
    taskRuns: {
      guild: { id: 'guild' },
      'story:trail-partner:first': { id: 'story' },
      'story:map-visitor:first': { id: 'story-two' },
    },
    marker: 'keep',
  };
  const result = retireStoryTaskRuns(state);
  assert.equal(result.changed, true);
  assert.deepEqual(result.state, {
    taskRuns: { guild: { id: 'guild' } },
    marker: 'keep',
  });
});

test('the migration removes an empty taskRuns field and leaves unrelated progress alone', () => {
  const result = retireStoryTaskRuns({ taskRuns: { 'story:map-visitor:first': {} }, value: 1 });
  assert.equal(result.changed, true);
  assert.deepEqual(result.state, { value: 1 });
  const untouched = { taskRuns: { guild: {} } };
  assert.equal(retireStoryTaskRuns(untouched).state, untouched);
});

test('loading tolerates retired story task runs so migration can remove them', () => {
  const parsed = parseProgress({
    ...newProgress(),
    account: 'account',
    taskRuns: {
      guild: {
        accountId: 'account',
        id: 'guild-run',
        definitionId: 'guild',
        startedAt: 1,
        observedAt: 1,
        objective: {
          kind: 'complete-todos',
          candidateIds: [],
          by: 'workspace',
          count: 1,
          matchedIds: [],
        },
        rewards: [{ kind: 'habitica-score', count: 1 }],
        editEventIds: [],
      },
      'story:trail-partner:first': { retired: true },
    },
  });
  assert.ok(parsed.taskRuns?.['story:trail-partner:first']);
  assert.equal(
    retireStoryTaskRuns(parsed).state.taskRuns?.['story:trail-partner:first'],
    undefined,
  );
  assert.ok(retireStoryTaskRuns(parsed).state.taskRuns?.guild);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { LocalWorldHistory } from '../src/features/world/adapters/LocalWorldHistory.js';
import {
  emptyHistory,
  observe,
  historyLimit,
  parseHistory,
  measureAtlas,
  describeObservation,
} from '../src/features/world/application/history/WorldHistory.js';
const at = Date.UTC(2026, 8, 1);
const page = {
  id: 'secret-doc',
  notebookId: 'secret-notebook',
  characters: 12,
  title: 'private title',
  created: '20200515113000',
};
const atlas = {
  notebooks: [{ id: 'secret-notebook', name: 'private name' }],
  pages: [page, { ...page, created: '20220230000000' }],
  references: [],
  referenceCount: 3,
  regionReferences: [{ sourceNotebookId: 'secret-notebook', targetNotebookId: 'other', count: 2 }],
};
const first = { at, oldest: 2020, newest: 2020, pages: 2, links: 3, bridges: 2, notebooks: 1 };
test('first observations describe existing notes, never invent creations or persist identifiers', () => {
  const result = measureAtlas(atlas, at).next().value;
  assert.deepEqual(result, first);
  assert.doesNotMatch(JSON.stringify(result), /private|secret/);
  assert.match(describeObservation(first), /起点/);
  assert.match(
    describeObservation({ ...first, pages: 1, bridges: 3 }, first),
    /笔记 −1 · 跨本引用 \+1/,
  );
});
test('unchanged, late and paused reports stay silent and the history is bounded', () => {
  const state = observe(emptyHistory(), first);
  assert.equal(observe(state, { ...first, at: at + 10 }), state);
  assert.equal(observe(state, { ...first, at: at - 1, pages: 4 }), state);
  assert.deepEqual(
    observe({ ...state, paused: true }, { ...first, at: at + 1, pages: 4 }).entries,
    [first],
  );
  let next = state;
  for (let i = 1; i <= 200; i++) next = observe(next, { ...first, at: at + i, pages: i + 2 });
  assert.equal(next.entries.length, historyLimit);
  assert.throws(() => parseHistory({ ...state, version: 2 }));
  assert.throws(() => parseHistory({ ...state, entries: [first, first] }));
});
test('large libraries yield between batches and pausing discards a partial scan', () => {
  let value: string | null = null;
  const queue: (() => void)[] = [];
  const history = new LocalWorldHistory(
    'scope',
    {
      getItem: () => value,
      setItem: (_, s) => {
        value = s;
      },
    },
    (run) => {
      queue.push(run);
      return () => {};
    },
  );
  const library = { ...atlas, pages: Array.from({ length: 50000 }, () => page) };
  history.index(library, at);
  assert.equal(value, null);
  queue.shift()!();
  assert.equal(value, null);
  history.change('pause');
  queue.shift()!();
  assert.deepEqual(history.read(), { ...emptyHistory(), paused: true });
  history.change('resume');
  history.index(library, at + 1);
  let batches = 0;
  while (queue.length) {
    queue.shift()!();
    batches++;
  }
  assert.ok(batches > 100);
  assert.equal(history.read().entries[0].pages, 50000);
  history.index(atlas, at + 2);
  history.stop();
  queue.shift()!();
  assert.equal(history.read().entries.length, 1);
  history.change('reset');
  assert.deepEqual(history.read(), emptyHistory());
  value = 'invalid';
  history.index(atlas, at + 3);
  queue.shift()!();
  assert.equal(value, 'invalid');
  assert.match(history.message, /保留/);
});

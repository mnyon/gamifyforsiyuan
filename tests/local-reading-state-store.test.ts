import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LocalReadingStateStore,
  parseReadingState,
} from '../src/features/story/adapters/LocalReadingStateStore.js';
import { recordReadingVisit } from '../src/features/story/domain/ReadingWindow.js';

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    values,
  };
}

test('reading state store writes a versioned window and reloads it', async () => {
  const memory = storage();
  const store = new LocalReadingStateStore('workspace', memory);
  assert.deepEqual(store.read().readingWindow.entries, []);
  await store.update((current) => ({
    ...current,
    readingWindow: recordReadingVisit(
      current.readingWindow,
      { pageId: 'page-a', at: 1000, source: 'open' },
      1000,
    ),
  }));
  assert.equal(JSON.parse(memory.values.get('workspace:reading') ?? '{}').version, 1);
  assert.deepEqual(
    store.read().readingWindow.entries.map(({ pageId }) => pageId),
    ['page-a'],
  );
});

test('reading state rejects unknown versions and malformed items', () => {
  assert.throws(() => parseReadingState({ version: 2 }), /版本/);
  assert.throws(
    () =>
      parseReadingState({
        version: 1,
        readingWindow: { entries: [{ pageId: 'a', lastAt: 1, opens: 1, edits: 0 }] },
        presence: {
          map: {
            'map-visitor': {
              characterId: 'map-visitor',
              item: {
                id: 'item',
                characterId: 'map-visitor',
                pageId: 'a',
                reason: 'unknown',
                score: 1,
              },
              selectedAt: 1,
            },
          },
          emotionalPageIds: [],
        },
      }),
    /阅读项/,
  );
});

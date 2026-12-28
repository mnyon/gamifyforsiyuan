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
            'cafe-regular': {
              characterId: 'cafe-regular',
              item: {
                id: 'item',
                characterId: 'cafe-regular',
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

test('a damaged cache can be read and rebuilt on the next visit', async () => {
  for (const raw of ['{', JSON.stringify({ version: 1, readingWindow: [] })]) {
    const memory = storage();
    memory.values.set('workspace:reading', raw);
    const store = new LocalReadingStateStore('workspace', memory);
    assert.deepEqual(store.read().readingWindow.entries, []);
    await store.update((current) => ({
      ...current,
      readingWindow: recordReadingVisit(
        current.readingWindow,
        { pageId: 'new-page', at: 1000, source: 'open' },
        1000,
      ),
    }));
    assert.equal(store.read().readingWindow.entries[0]?.pageId, 'new-page');
  }
});

test('a newer reading state is preserved and storage failures reach the caller', async () => {
  const memory = storage();
  const raw = JSON.stringify({ version: 2, readingWindow: { entries: [] } });
  memory.values.set('workspace:reading', raw);
  const store = new LocalReadingStateStore('workspace', memory);
  await assert.rejects(
    store.update((current) => ({ ...current })),
    /版本/,
  );
  assert.equal(memory.values.get('workspace:reading'), raw);

  const unavailable = new LocalReadingStateStore('workspace', {
    ...memory,
    getItem: () => {
      throw new DOMException('blocked', 'SecurityError');
    },
  });
  assert.throws(() => unavailable.read(), { name: 'SecurityError' });
});

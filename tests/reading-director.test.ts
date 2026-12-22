import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadingDirector } from '../src/features/story/application/ReadingDirector.js';
import type {
  ReadingRandom,
  ReadingSignalReader,
  ReadingStateStore,
} from '../src/features/story/application/ReadingPorts.js';
import type { NoteSignal } from '../src/features/story/domain/ReadingSignal.js';
import { emptyReadingState, type ReadingState } from '../src/features/story/domain/ReadingState.js';
import { recordReadingVisit } from '../src/features/story/domain/ReadingWindow.js';
import {
  productionReadingCharacterIds,
  type ReadingCharacterId,
} from '../src/features/story/domain/ReadingTypes.js';

const signal = (overrides: Partial<NoteSignal>): NoteSignal => ({
  pageId: 'page',
  path: '/Notes/page',
  updatedAt: 1,
  blockCount: 0,
  headingCount: 0,
  tableCount: 0,
  imageCount: 0,
  characters: 0,
  emotionTerms: 0,
  emotionHits: 0,
  ...overrides,
});

function harness(cast?: readonly ReadingCharacterId[]) {
  const now = new Date(2026, 11, 13, 10, 0).getTime();
  let state = emptyReadingState();
  for (const pageId of ['one', 'two', 'three', 'long', 'sparse']) {
    state = {
      ...state,
      readingWindow: recordReadingVisit(
        state.readingWindow,
        { pageId, at: now - 1000, source: 'open' },
        now,
      ),
    };
  }
  const store: ReadingStateStore = {
    read: () => state,
    update: async (change) => {
      state = change(state) as ReadingState;
    },
  };
  const reader: ReadingSignalReader = {
    async read() {
      return [
        signal({ pageId: 'one', blockCount: 20, emotionTerms: 3, emotionHits: 5 }),
        signal({ pageId: 'two', blockCount: 20, emotionTerms: 2, emotionHits: 3 }),
        signal({ pageId: 'three', blockCount: 20, emotionTerms: 2, emotionHits: 4 }),
        signal({ pageId: 'long', blockCount: 90, characters: 8000 }),
        signal({ pageId: 'sparse', blockCount: 2, imageCount: 1 }),
      ];
    },
  };
  const random: ReadingRandom = { next: () => 0.1 };
  return {
    director: new ReadingDirector(store, reader, { now: () => now }, random, cast),
    state: () => state,
    visit: (pageId: string, at: number, source: 'open' | 'edit' = 'open') => {
      state = {
        ...state,
        readingWindow: recordReadingVisit(state.readingWindow, { pageId, at, source }, at),
      };
    },
  };
}

test('reading director freezes a cafe host and applies strong emotional interrupt', async () => {
  const test = harness();
  const first = await test.director.resolveCafe();
  assert.equal(first?.characterId, 'cafe-regular');
  assert.equal(first?.forced, true);
  assert.equal(first?.item?.pageId, 'one');
  const second = await test.director.resolveCafe();
  assert.deepEqual(second, first);
  assert.equal(test.state().presence.emotionalConsumedSlotKey, '2026-12-13:dawn');
});

test('reading director resolves map presence for all three characters', async () => {
  const test = harness();
  const state = await test.director.resolveMap();
  assert.deepEqual(Object.keys(state.map).sort(), ['cafe-regular', 'map-visitor', 'trail-partner']);
});

test('cafe presence marks the recommendation opened after it was frozen', async () => {
  const test = harness();
  const now = new Date(2026, 11, 13, 10, 0).getTime();
  const first = await test.director.resolveCafe();
  assert.ok(first?.item);
  assert.equal(first?.itemOpened, false);
  test.visit(first.item.pageId, now + 1000);
  const second = await test.director.resolveCafe();
  assert.equal(second?.item?.pageId, first.item.pageId);
  assert.equal(second?.itemOpened, true);
});

test('production reading cast keeps only the window regular in cafe and on the map', async () => {
  const test = harness(productionReadingCharacterIds);
  const cafe = await test.director.resolveCafe();
  assert.equal(cafe?.characterId, 'cafe-regular');
  assert.equal(cafe?.item?.characterId, 'cafe-regular');
  const state = await test.director.resolveMap();
  assert.deepEqual(Object.keys(state.map), ['cafe-regular']);
  assert.equal(state.map['cafe-regular']?.characterId, 'cafe-regular');
});

test('reading director limits map items to visible settlement pages and records consumption', async () => {
  const test = harness();
  const state = await test.director.resolveMap(['one', 'two', 'three']);
  assert.deepEqual(Object.keys(state.map), ['cafe-regular']);
  const item = state.map['cafe-regular']?.item;
  assert.ok(item);
  assert.equal((await test.director.resolveCafe())?.regularMapReadingOpened, undefined);
  await test.director.consumeMap('cafe-regular', item.pageId);
  assert.ok(test.state().presence.map['cafe-regular']?.consumedAt);
  assert.equal((await test.director.resolveCafe())?.regularMapReadingOpened, true);
});

test('cafe offers writing conversation only after a recent edit', async () => {
  const test = harness();
  const now = new Date(2026, 11, 13, 10, 0).getTime();
  assert.equal((await test.director.resolveCafe())?.hasRecentWriting, undefined);
  test.visit('one', now, 'edit');
  assert.equal((await test.director.resolveCafe())?.hasRecentWriting, true);
});

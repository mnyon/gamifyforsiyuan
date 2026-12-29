import assert from 'node:assert/strict';
import test from 'node:test';
import { CafeMapNarrator } from '../src/features/story/application/CafeMapNarrator.js';
import {
  defaultCafePreferences,
  type CafeMapLine,
  type CafeMapLineStore,
  type CafeMemoryStore,
  type CafePageReader,
  type CafePreferences,
  type CafePreferencesStore,
} from '../src/features/story/application/CafeChatPorts.js';
import type { CafeMemoryEntry } from '../src/features/story/domain/CafeMemory.js';
import type { CafeMapReasonTurn } from '../src/features/story/application/CafeReply.js';

function deps(initial: Partial<CafePreferences> = {}) {
  let lines: readonly CafeMapLine[] = [];
  let preferences: CafePreferences = { ...defaultCafePreferences, ...initial };
  const memories: readonly CafeMemoryEntry[] = [
    {
      id: 'memory-1',
      kind: 'player-word',
      text: '窗外下雨的时候，路灯被拉得很长。',
      source: 'conversation',
      tags: ['下雨'],
      importance: 0.7,
      createdAt: 1,
      visitId: 'visit-1',
      entryId: 'entry-1',
    },
  ];
  const memoryStore: CafeMemoryStore = { read: () => memories, update: async () => {} };
  const preferenceStore: CafePreferencesStore = {
    read: () => preferences,
    update: async (change) => {
      preferences = change(preferences);
    },
  };
  const lineStore: CafeMapLineStore = {
    read: () => lines,
    save: async (key, text) => {
      lines = [...lines.filter((line) => line.key !== key), { key, text, createdAt: 2 }];
    },
  };
  const pages: CafePageReader = {
    read: async (pageIds) =>
      pageIds.map((pageId) => ({
        pageId,
        title: '雨天',
        text: '窗外下雨的时候，路灯被拉得很长。',
      })),
  };
  return {
    memoryStore,
    preferenceStore,
    lineStore,
    pages,
    get lines() {
      return lines;
    },
  };
}

test('the map narrator generates one reason per presence and reuses the cached line', async () => {
  const state = deps();
  const turns: CafeMapReasonTurn[] = [];
  const narrator = new CafeMapNarrator({
    memories: state.memoryStore,
    preferences: state.preferenceStore,
    pages: state.pages,
    lines: state.lineStore,
    reason: async (turn) => {
      turns.push(turn);
      return '这页的雨声让我停了一会儿。';
    },
    now: () => new Date(2026, 11, 13, 23, 0, 0).getTime(),
  });
  const input = { characterId: 'cafe-regular', pageId: 'page-rain', selectedAt: 10 };
  assert.equal(await narrator.lineFor(input), '这页的雨声让我停了一会儿。');
  assert.equal(await narrator.lineFor(input), '这页的雨声让我停了一会儿。');
  assert.equal(turns.length, 1);
  assert.equal(turns[0]?.title, '雨天');
  assert.equal(turns[0]?.period, 'night');
  assert.ok(turns[0]?.memories.length);
  assert.equal(state.lines.length, 1);
  assert.equal(await narrator.lineFor({ ...input, selectedAt: 11 }), '这页的雨声让我停了一会儿。');
  assert.equal(turns.length, 2);
});

test('the map narrator stays silent without a model, without page sharing or on failure', async () => {
  const hidden = deps({ shareReadingWindow: false });
  const hiddenNarrator = new CafeMapNarrator({
    memories: hidden.memoryStore,
    preferences: hidden.preferenceStore,
    pages: hidden.pages,
    lines: hidden.lineStore,
    reason: async () => '不该出现',
  });
  assert.equal(
    await hiddenNarrator.lineFor({
      characterId: 'cafe-regular',
      pageId: 'page-rain',
      selectedAt: 1,
    }),
    undefined,
  );
  const failing = deps();
  const failingNarrator = new CafeMapNarrator({
    memories: failing.memoryStore,
    preferences: failing.preferenceStore,
    pages: failing.pages,
    lines: failing.lineStore,
    reason: async () => {
      throw new Error('Fictional provider failure');
    },
  });
  assert.equal(
    await failingNarrator.lineFor({
      characterId: 'cafe-regular',
      pageId: 'page-rain',
      selectedAt: 1,
    }),
    undefined,
  );
  const noModel = deps();
  const noModelNarrator = new CafeMapNarrator({
    memories: noModel.memoryStore,
    preferences: noModel.preferenceStore,
    pages: noModel.pages,
    lines: noModel.lineStore,
  });
  assert.equal(
    await noModelNarrator.lineFor({
      characterId: 'cafe-regular',
      pageId: 'page-rain',
      selectedAt: 1,
    }),
    undefined,
  );
  const other = deps();
  const otherNarrator = new CafeMapNarrator({
    memories: other.memoryStore,
    preferences: other.preferenceStore,
    pages: other.pages,
    lines: other.lineStore,
    reason: async () => '不该出现',
  });
  assert.equal(
    await otherNarrator.lineFor({
      characterId: 'unknown-character',
      pageId: 'page-rain',
      selectedAt: 1,
    }),
    undefined,
  );
});

test('map reasons coalesce concurrent requests and cannot cross privacy changes', async () => {
  const state = deps();
  const input = { characterId: 'cafe-regular', pageId: 'page-rain', selectedAt: 9 };
  let calls = 0;
  const narrator = new CafeMapNarrator({
    memories: state.memoryStore,
    preferences: state.preferenceStore,
    pages: state.pages,
    lines: state.lineStore,
    reason: async (turn) => {
      calls++;
      return turn.memories.length ? '有记忆' : '仅页面';
    },
  });
  assert.deepEqual(await Promise.all([narrator.lineFor(input), narrator.lineFor(input)]), [
    '有记忆',
    '有记忆',
  ]);
  assert.equal(calls, 1);
  await state.preferenceStore.update((p) => ({ ...p, shareMemory: false }));
  assert.equal(await narrator.lineFor(input), '仅页面');
  await state.preferenceStore.update((p) => ({ ...p, shareReadingWindow: false }));
  assert.equal(await narrator.lineFor(input), undefined);
  assert.equal(calls, 2);
});

test('a delayed model line is discarded when page sharing changes mid-request', async () => {
  const state = deps();
  const narrator = new CafeMapNarrator({
    memories: state.memoryStore,
    preferences: state.preferenceStore,
    pages: state.pages,
    lines: state.lineStore,
    reason: async () => {
      await state.preferenceStore.update((p) => ({ ...p, shareReadingWindow: false }));
      return '应丢弃';
    },
  });
  assert.equal(
    await narrator.lineFor({ characterId: 'cafe-regular', pageId: 'page-rain', selectedAt: 7 }),
    undefined,
  );
  assert.equal(state.lines.length, 0);
});

test('a familiar settlement gets a local line without reading the note or contacting a model', async () => {
  const state = deps();
  const narrator = new CafeMapNarrator({
    memories: {
      ...state.memoryStore,
      read: () => [
        {
          ...state.memoryStore.read()[0]!,
          kind: 'note',
          source: 'reading',
          pageId: 'rain',
          readingDays: 3,
        },
      ],
    },
    preferences: state.preferenceStore,
    lines: state.lineStore,
    pages: { read: async () => assert.fail('should not read a page') },
    reason: async () => assert.fail('should not contact the model'),
  });
  const input = {
    characterId: 'cafe-regular',
    selectedAt: 1,
    pageId: 'rain',
    revisitTitle: '雨天',
  };
  assert.match((await narrator.lineFor(input))!, /「雨天」这条路/);
  assert.equal(state.lines.length, 0);
  await state.preferenceStore.update((p) => ({ ...p, shareReadingWindow: false }));
  assert.equal(await narrator.lineFor(input), undefined);
});

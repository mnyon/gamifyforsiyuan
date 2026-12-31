import assert from 'node:assert/strict';
import test from 'node:test';
import { LocalCafeMemory } from '../src/features/story/adapters/LocalCafeMemory.js';
import { LocalCafePreferences } from '../src/features/story/adapters/LocalCafePreferences.js';
import { LocalCafeReactionLog } from '../src/features/story/adapters/LocalCafeReactionLog.js';
import {
  forgetCafeMemory,
  indexCafeMemory,
  memoryFromPage,
  recallCafeMemory,
  selectCafeMemories,
  upsertPageMemories,
  type CafeMemoryEntry,
} from '../src/features/story/domain/CafeMemory.js';
import {
  extractKeywords,
  rankBySimilarity,
  tokenize,
} from '../src/features/story/domain/TextStatistics.js';

function storage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

function entry(overrides: Partial<CafeMemoryEntry> = {}): CafeMemoryEntry {
  return {
    id: 'memory-1',
    kind: 'player-word',
    text: '今天下雨了，我在窗边写了一会儿。',
    source: 'conversation',
    tags: ['下雨'],
    importance: 0.7,
    createdAt: 100,
    visitId: 'visit-1',
    entryId: 'entry-1',
    ...overrides,
  };
}

test('tokenization drops stopwords and keeps content words for statistics', () => {
  const tokens = tokenize('今天下雨了，我有点累。');
  assert.ok(tokens.includes('下雨'));
  assert.ok(tokens.includes('累'));
  assert.equal(tokens.includes('今天'), false);
  assert.equal(tokens.includes('的'), false);
  assert.deepEqual(
    extractKeywords('今天下雨了，我在窗边写了一会儿。', [], 3).includes('下雨'),
    true,
  );
});

test('similarity ranking finds shared topics and ignores unrelated text', () => {
  const matches = rankBySimilarity('今天又下雨了', [
    { id: 'rain', text: '窗外下雨的时候，路灯被拉得很长。' },
    { id: 'food', text: '晚饭吃了甜蛋糕。' },
  ]);
  assert.equal(matches[0]?.id, 'rain');
  assert.ok(matches[0]?.shared.includes('下雨'));
  assert.equal(
    matches.some(({ id }) => id === 'food'),
    false,
  );
});

test('memory recall excludes the current entry and respects the similarity threshold', () => {
  const memories = [
    entry({ id: 'old-rain', text: '下雨天我总是想起窗边的路灯。' }),
    entry({ id: 'current', text: '今天又下雨了。', entryId: 'entry-current' }),
    entry({ id: 'food', text: '晚饭吃了甜蛋糕。' }),
  ];
  const matches = recallCafeMemory('今天又下雨了', memories, {
    excludeEntryId: 'entry-current',
    limit: 1,
  });
  assert.deepEqual(
    matches.map(({ entry: match }) => match.id),
    ['old-rain'],
  );
  assert.deepEqual(recallCafeMemory('完全无关的一句话', memories), []);
});

test('memory indexes project time, page, kind, source and tags from one log', () => {
  const entries = [
    entry({ id: 'a', createdAt: 10, kind: 'player-word', tags: ['雨'] }),
    entry({
      id: 'b',
      createdAt: 20,
      kind: 'note',
      source: 'reading',
      pageId: 'page-1',
      tags: ['雨', '夜'],
    }),
  ];
  const indexes = indexCafeMemory(entries);
  assert.deepEqual(
    indexes.byTime.map(({ id }) => id),
    ['b', 'a'],
  );
  assert.deepEqual(
    indexes.byPage.get('page-1')?.map(({ id }) => id),
    ['b'],
  );
  assert.deepEqual(
    indexes.byKind.get('player-word')?.map(({ id }) => id),
    ['a'],
  );
  assert.deepEqual(
    indexes.bySource.get('reading')?.map(({ id }) => id),
    ['b'],
  );
  assert.deepEqual(
    indexes.byTag.get('雨')?.map(({ id }) => id),
    ['a', 'b'],
  );
});

test('deleting a journal entry forgets derived memories but keeps page memories', () => {
  const memories = [
    entry({ id: 'derived', entryId: 'entry-1' }),
    entry({
      id: 'note',
      kind: 'note',
      source: 'reading',
      pageId: 'page-1',
      entryId: undefined,
    }),
  ];
  const kept = forgetCafeMemory(memories, new Set(['entry-1']));
  assert.deepEqual(
    kept.map(({ id }) => id),
    ['note'],
  );
});

test('page memories refresh by page id instead of duplicating the same page', () => {
  const first = memoryFromPage(
    { pageId: 'page-1', title: '雨天', text: '窗外下雨了。' },
    { id: 'm1', now: 1, tags: ['下雨'] },
  );
  const second = memoryFromPage(
    { pageId: 'page-1', title: '雨天', text: '雨停了。' },
    { id: 'm2', now: 2, tags: ['雨停'] },
  );
  const other = entry({ id: 'm3' });
  const merged = upsertPageMemories([first, other], [second]);
  assert.equal(merged[1]?.text, second.text);
  assert.deepEqual(
    merged.map(({ id }) => id),
    ['m3', 'm1'],
  );
});

test('local memory store round-trips entries and rejects corrupt data', async () => {
  const store = storage();
  const memory = new LocalCafeMemory('workspace', store);
  assert.deepEqual(memory.read(), []);
  await memory.update(() => [entry()]);
  assert.deepEqual(memory.read(), [entry()]);
  store.data.set('workspace:cafe-memory', JSON.stringify({ version: 2, entries: [] }));
  assert.throws(() => memory.read(), /咖啡屋记忆格式不正确/);
  store.data.set('workspace:cafe-memory', JSON.stringify({ version: 1, entries: [{ id: 'x' }] }));
  assert.throws(() => memory.read(), /咖啡屋记忆格式不正确/);
});

test('local preferences default to on and fall back safely when corrupt', async () => {
  const store = storage();
  const preferences = new LocalCafePreferences('workspace', store);
  assert.deepEqual(preferences.read(), {
    richReplyEnabled: true,
    replyEnabled: true,
    shareMemory: true,
    shareReadingWindow: true,
    developerTools: false,
  });
  store.data.set(
    'workspace:cafe-preferences',
    JSON.stringify({
      version: 1,
      replyEnabled: true,
      shareMemory: true,
      shareReadingWindow: true,
      developerTools: false,
    }),
  );
  assert.equal(preferences.read().richReplyEnabled, true);
  await preferences.update((current) => ({ ...current, richReplyEnabled: false }));
  assert.equal(preferences.read().richReplyEnabled, false);
  await preferences.update((current) => ({ ...current, richReplyEnabled: true }));
  assert.equal(preferences.read().richReplyEnabled, true);
  await preferences.update((current) => ({ ...current, replyEnabled: false }));
  assert.equal(preferences.read().replyEnabled, false);
  store.data.set('workspace:cafe-preferences', '{not json');
  assert.equal(preferences.read().replyEnabled, true);
});

test('reaction log keeps a bounded history and removes traces of forgotten entries', async () => {
  const store = storage();
  const log = new LocalCafeReactionLog('workspace', store);
  const trace = (index: number) => ({
    id: 'trace-' + index,
    visitId: 'visit-1',
    entryId: 'entry-' + index,
    at: index,
    text: '今天下雨了',
    emotion: 'neutral',
    emotionScore: 0,
    keywords: ['下雨'],
    expression: 'quiet',
    emoji: '🌧️',
  });
  for (let index = 0; index < 205; index++) await log.append(trace(index));
  const traces = log.read();
  assert.equal(traces.length, 200);
  assert.equal(traces[0]?.id, 'trace-5');
  await log.remove(new Set(['entry-204']));
  assert.equal(
    log.read().some(({ entryId }) => entryId === 'entry-204'),
    false,
  );
});

test('model context skips repeated opening lines and keeps distinct relevant memories', () => {
  const values = [
    entry({ id: 'a', kind: 'opening', text: '窗边的雨' }),
    entry({ id: 'b', kind: 'action', text: '窗边的雨' }),
    entry({ id: 'c', kind: 'reaction', text: '☔' }),
    entry({ id: 'd', text: '  窗边的雨  ' }),
    entry({ id: 'e', text: '窗边的雨' }),
    entry({ id: 'f', text: '街灯' }),
  ];
  assert.deepEqual(
    selectCafeMemories('窗边的雨', values, 2).map((item) => item.text.trim()),
    ['窗边的雨', '街灯'],
  );
});

test('older snapshots cannot replace a renamed page or create another day of reading', () => {
  const note = (title: string, at: number) =>
    memoryFromPage(
      { title, pageId: 'rain', text: '' },
      { id: title, now: at, lastReadAt: at, tags: [] },
    );
  const first = note('旧题', 1000);
  const next = note('新题', 2000);
  const updated = upsertPageMemories([first], [next]);
  assert.equal(updated[0]?.readingDays, 1);
  assert.equal(updated[0]?.title, '新题');
  assert.deepEqual(upsertPageMemories(updated, [first]), updated);
});

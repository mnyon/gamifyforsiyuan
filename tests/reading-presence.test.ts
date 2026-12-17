import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consumeMapPresence,
  emptyReadingPresence,
  noteEmotionalPage,
  resolveCafePresence,
  resolveMapPresence,
} from '../src/features/story/domain/ReadingPresence.js';
import { buildReadingCandidates } from '../src/features/story/domain/ReadingSelection.js';
import { periodAt } from '../src/features/story/domain/ReadingSchedule.js';
import type { NoteSignal } from '../src/features/story/domain/ReadingSignal.js';
import {
  emptyReadingWindow,
  recordReadingVisit,
} from '../src/features/story/domain/ReadingWindow.js';

const signal = (overrides: Partial<NoteSignal>): NoteSignal => ({
  pageId: 'page',
  path: '/notes/page',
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

const candidates = buildReadingCandidates([
  signal({ pageId: 'emotional', blockCount: 20, emotionTerms: 3, emotionHits: 5 }),
  signal({ pageId: 'sparse', blockCount: 2, imageCount: 1 }),
  signal({ pageId: 'long', blockCount: 90, characters: 8000 }),
]);

test('cafe presence stays fixed inside one time period and recomputes at the next', () => {
  const morning = new Date(2026, 11, 13, 10, 0).getTime();
  const later = new Date(2026, 11, 13, 10, 30).getTime();
  const afternoon = new Date(2026, 11, 13, 11, 0).getTime();
  const first = resolveCafePresence(emptyReadingPresence(), candidates, morning, () => 0.1);
  const second = resolveCafePresence(first, candidates, later, () => 0.9);
  assert.deepEqual(second.cafe, first.cafe);

  const next = resolveCafePresence(second, candidates, afternoon, () => 0.9);
  assert.notEqual(next.cafe?.slotKey, first.cafe?.slotKey);
  assert.equal(next.cafe?.selectedAt, afternoon);
});

test('a cafe visit without a recommendation can pick one on a same-period return', () => {
  const now = new Date(2026, 11, 13, 10, 0).getTime();
  const noCandidates = buildReadingCandidates([]);
  const initial = resolveCafePresence(emptyReadingPresence(), noCandidates, now, () => 0.1);
  const stillEmpty = resolveCafePresence(initial, noCandidates, now + 1000, () => 0.1);
  assert.equal(initial.cafe?.characterId, 'cafe-regular');
  assert.equal(initial.cafe?.item, null);
  assert.deepEqual(stillEmpty.cafe, initial.cafe);

  const eligible = buildReadingCandidates([signal({ pageId: 'one-sparse-page', blockCount: 2 })]);
  const recommended = resolveCafePresence(stillEmpty, eligible, now + 2000, () => 0.1);
  assert.equal(recommended.cafe?.slotKey, initial.cafe?.slotKey);
  assert.equal(recommended.cafe?.characterId, 'map-visitor');
  assert.equal(recommended.cafe?.item?.pageId, 'one-sparse-page');

  const returnAgain = resolveCafePresence(recommended, candidates, now + 3000, () => 0.9);
  assert.deepEqual(returnAgain.cafe, recommended.cafe);
});

test('three distinct emotional pages force the girl on the next cafe opening only once', () => {
  const now = new Date(2026, 11, 13, 10, 0).getTime();
  const slotKey = periodAt(now).slotKey;
  let state = resolveCafePresence(emptyReadingPresence(), candidates, now, () => 0.9);
  state = noteEmotionalPage(state, 'one', slotKey, true);
  state = noteEmotionalPage(state, 'two', slotKey, true);
  state = noteEmotionalPage(state, 'one', slotKey, true);
  state = noteEmotionalPage(state, 'three', slotKey, true);
  assert.equal(state.emotionalPageIds.length, 3);

  const forced = resolveCafePresence(state, candidates, now + 1000, () => 0.9);
  assert.equal(forced.cafe?.characterId, 'cafe-regular');
  assert.equal(forced.cafe?.forced, true);
  const sameSlot = resolveCafePresence(forced, candidates, now + 2000, () => 0.1);
  assert.deepEqual(sameSlot.cafe, forced.cafe);

  const nextSlot = resolveCafePresence(
    sameSlot,
    candidates,
    new Date(2026, 11, 13, 11, 0).getTime(),
    () => 0.1,
  );
  assert.equal(nextSlot.cafe?.forced, false);
});

test('map presence persists while ignored and all three characters can appear', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  const window = emptyReadingWindow();
  const first = resolveMapPresence(emptyReadingPresence(), candidates, now, window, () => 0.1);
  assert.deepEqual(Object.keys(first.map).sort(), ['cafe-regular', 'map-visitor', 'trail-partner']);
  const later = resolveMapPresence(first, candidates, now + 30 * 60 * 1000, window, () => 0.9);
  assert.deepEqual(later.map, first.map);
});

test('map resets after the local 04:00 boundary', () => {
  const before = new Date(2026, 11, 14, 3, 59).getTime();
  const after = new Date(2026, 11, 14, 4, 0).getTime();
  const window = emptyReadingWindow();
  const first = resolveMapPresence(emptyReadingPresence(), candidates, before, window, () => 0.1);
  assert.equal(first.mapDayKey, '2026-12-13');
  const next = resolveMapPresence(first, candidates, after, window, () => 0.1);
  assert.equal(next.mapDayKey, '2026-12-14');
  assert.equal(next.map['cafe-regular']?.selectedAt, after);
});

test('a consumed map item stays gone until two hours or five other pages', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  let window = emptyReadingWindow();
  const initial = resolveMapPresence(emptyReadingPresence(), candidates, now, window, () => 0.1);
  const current = initial.map['map-visitor'];
  assert.ok(current);
  const consumed = consumeMapPresence(initial, 'map-visitor', current.item.pageId, now);
  assert.equal(consumed.map['map-visitor']?.consumedAt, now);

  const cooling = resolveMapPresence(consumed, candidates, now + 1000, window, () => 0.9);
  assert.equal(cooling.map['map-visitor']?.consumedAt, now);

  for (let index = 0; index < 5; index++)
    window = recordReadingVisit(
      window,
      {
        pageId: 'other-' + index,
        at: now + 1000 + index,
        source: 'open',
      },
      now + 2000,
    );
  const refreshed = resolveMapPresence(consumed, candidates, now + 2000, window, () => 0.9);
  assert.equal(refreshed.map['map-visitor']?.consumedAt, undefined);
  assert.equal(refreshed.map['map-visitor']?.selectedAt, now + 2000);

  const afterTwoHours = resolveMapPresence(
    consumed,
    candidates,
    now + 2 * 60 * 60 * 1000,
    emptyReadingWindow(),
    () => 0.9,
  );
  assert.equal(afterTwoHours.map['map-visitor']?.consumedAt, undefined);
});

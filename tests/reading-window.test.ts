import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activeReadingEntries,
  emptyReadingWindow,
  pagesVisitedSince,
  recordReadingVisit,
} from '../src/features/story/domain/ReadingWindow.js';

test('reading window keeps the latest visit per page and counts editing separately', () => {
  const now = 2_000_000;
  const first = recordReadingVisit(
    emptyReadingWindow(),
    { pageId: 'page-a', at: now - 3000, source: 'open' },
    now,
  );
  const second = recordReadingVisit(
    first,
    { pageId: 'page-a', at: now - 2000, source: 'edit' },
    now,
  );
  const third = recordReadingVisit(
    second,
    { pageId: 'page-b', at: now - 1000, source: 'map-open' },
    now,
  );

  assert.deepEqual(
    third.entries.map(({ pageId, opens, edits }) => ({ pageId, opens, edits })),
    [
      { pageId: 'page-b', opens: 1, edits: 0 },
      { pageId: 'page-a', opens: 1, edits: 1 },
    ],
  );
  assert.deepEqual(pagesVisitedSince(third, now - 1500), ['page-b']);
});

test('reading window expires old visits and limits its page budget', () => {
  const now = 10_000_000;
  let window = emptyReadingWindow();
  for (let index = 0; index < 5; index++) {
    window = recordReadingVisit(
      window,
      { pageId: 'page-' + index, at: now - index, source: 'open' },
      now,
      { maxPages: 3, ttlMs: 100 },
    );
  }
  assert.deepEqual(
    activeReadingEntries(window, now, { maxPages: 3, ttlMs: 100 }).map(({ pageId }) => pageId),
    ['page-0', 'page-1', 'page-2'],
  );

  const expired = recordReadingVisit(
    window,
    { pageId: 'new-page', at: now + 200, source: 'open' },
    now + 200,
    { maxPages: 3, ttlMs: 100 },
  );
  assert.deepEqual(
    expired.entries.map(({ pageId }) => pageId),
    ['new-page'],
  );
});

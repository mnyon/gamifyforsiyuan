import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapCooldownElapsed,
  mapDayKey,
  periodAt,
} from '../src/features/story/domain/ReadingSchedule.js';
import {
  emptyReadingWindow,
  recordReadingVisit,
} from '../src/features/story/domain/ReadingWindow.js';

test('cafe periods use local wall-clock boundaries and keep the night across midnight', () => {
  assert.equal(periodAt(new Date(2026, 11, 13, 5, 59).getTime()).slotKey, '2026-12-12:night');
  assert.equal(periodAt(new Date(2026, 11, 13, 6, 0).getTime()).slotKey, '2026-12-13:dawn');
  assert.equal(periodAt(new Date(2026, 11, 13, 21, 59).getTime()).slotKey, '2026-12-13:dusk');
  assert.equal(periodAt(new Date(2026, 11, 13, 22, 0).getTime()).slotKey, '2026-12-13:night');
  assert.equal(periodAt(new Date(2026, 11, 14, 2, 0).getTime()).slotKey, '2026-12-13:night');
});

test('map day changes at local 04:00', () => {
  assert.equal(mapDayKey(new Date(2026, 11, 14, 3, 59).getTime()), '2026-12-13');
  assert.equal(mapDayKey(new Date(2026, 11, 14, 4, 0).getTime()), '2026-12-14');
});

test('map cooldown ends after two hours or five other pages', () => {
  const now = new Date(2026, 11, 13, 9, 0).getTime();
  let window = emptyReadingWindow();
  for (let index = 0; index < 5; index++)
    window = recordReadingVisit(
      window,
      { pageId: 'other-' + index, at: now + 1 + index, source: 'open' },
      now + 10,
    );
  assert.equal(mapCooldownElapsed(now, 'item', now + 10, window), true);
  assert.equal(
    mapCooldownElapsed(now, 'item', now + 2 * 60 * 60 * 1000, emptyReadingWindow()),
    true,
  );
  assert.equal(mapCooldownElapsed(now, 'item', now + 1000, emptyReadingWindow()), false);
});

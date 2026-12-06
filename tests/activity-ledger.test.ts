import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITY_LEDGER_VERSION,
  localActivityDays,
  localActivitySnapshot,
  mergeActivityShards,
  type ActivityShard,
} from '../src/features/progress/domain/ActivityLedger.js';
import { calendarDay, newProgress } from '../src/features/progress/domain/TodoProgress.js';
import type { ActivityDay } from '../src/features/progress/domain/types.js';

const now = new Date(2026, 11, 6, 12).getTime();
const today = calendarDay(now);
const yesterday = calendarDay(now - 86400000);

const day = (inserted: number, blocks = 0): ActivityDay => ({
  inserted,
  deleted: 0,
  maintenance: 0,
  blocks: Object.fromEntries(
    Array.from({ length: blocks }, (_, index) => [
      `2026120600000${index}-aaaaaaa`,
      { inserted: 1, deleted: 0, previousUpdated: null, contribution: 0 },
    ]),
  ),
  editingRewards: 0,
  maintenanceReward: false,
  editingTarget: 400,
  maintenanceTarget: 1,
});

function shard(deviceId: string, days: ActivityShard['days']): ActivityShard {
  return { version: ACTIVITY_LEDGER_VERSION, deviceId, updatedAt: now, days };
}

test('local activity days are compact and bounded to the ledger window', () => {
  const state = newProgress();
  state.activity = {
    version: 1,
    editingBaseline: 400,
    maintenanceBaseline: 1,
    current: today,
    days: {
      [today]: day(120, 3),
      [calendarDay(now - 400 * 86400000)]: day(50, 2),
    },
  };
  assert.deepEqual(localActivityDays(state, now), {
    [today]: { inserted: 120, deleted: 0, maintenance: 0, todos: 0, blocks: 3 },
  });
  const snapshot = localActivitySnapshot(state, now);
  assert.equal(snapshot.source, 'local');
  assert.equal(snapshot.devices, 1);
  assert.deepEqual(snapshot.days, {
    [today]: { inserted: 120, deleted: 0, maintenance: 0, todos: 0, blocks: 3 },
  });
});

test('different devices sum while duplicate copies of one device take the newest counts', () => {
  const merged = mergeActivityShards(
    [
      shard('device-a', {
        [today]: { inserted: 100, deleted: 10, maintenance: 0.2, todos: 1, blocks: 2 },
      }),
      shard('device-a', {
        [today]: { inserted: 150, deleted: 10, maintenance: 0.2, todos: 2, blocks: 3 },
      }),
      shard('device-b', {
        [today]: { inserted: 200, deleted: 20, maintenance: 0.4, todos: 3, blocks: 4 },
      }),
    ],
    now,
  );
  assert.equal(merged.devices, 2);
  assert.equal(merged.days[today].inserted, 350);
  assert.equal(merged.days[today].deleted, 30);
  assert.ok(Math.abs(merged.days[today].maintenance - 0.6) < 1e-12);
  assert.equal(merged.days[today].todos, 5);
  assert.equal(merged.days[today].blocks, 7);
});

test('merging ignores stale and future days without mutating shards', () => {
  const input = shard('device-a', {
    [calendarDay(now - 400 * 86400000)]: {
      inserted: 999,
      deleted: 0,
      maintenance: 0,
      todos: 0,
      blocks: 1,
    },
    [calendarDay(now + 86400000)]: {
      inserted: 999,
      deleted: 0,
      maintenance: 0,
      todos: 0,
      blocks: 1,
    },
    [yesterday]: { inserted: 40, deleted: 0, maintenance: 0, todos: 0, blocks: 1 },
  });
  const before = JSON.stringify(input);
  const merged = mergeActivityShards([input], now);
  assert.deepEqual(Object.keys(merged.days), [yesterday]);
  assert.equal(JSON.stringify(input), before);
});

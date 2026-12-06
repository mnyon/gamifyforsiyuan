import test from 'node:test';
import assert from 'node:assert/strict';
import { ActivityLedgerFlow, type ActivityLedgerHost } from '../src/plugin/activityLedgerFlow.js';
import { ActivityProgress } from '../src/features/progress/domain/ActivityProgress.js';
import {
  ACTIVITY_LEDGER_VERSION,
  type ActivityShard,
} from '../src/features/progress/domain/ActivityLedger.js';
import { calendarDay, newProgress } from '../src/features/progress/domain/TodoProgress.js';
import type { ActivityDay } from '../src/features/progress/domain/types.js';

const now = Date.now();
const today = calendarDay(now);

function localActivity() {
  const state = newProgress();
  const day: ActivityDay = {
    inserted: 100,
    deleted: 0,
    maintenance: 0,
    todos: 1,
    blocks: {
      '20261206000000-aaaaaaa': {
        inserted: 1,
        deleted: 0,
        previousUpdated: null,
        contribution: 0,
      },
    },
    editingRewards: 0,
    maintenanceReward: false,
    editingTarget: 400,
    maintenanceTarget: 1,
  };
  state.activity = {
    version: 1,
    editingBaseline: 400,
    maintenanceBaseline: 1,
    current: today,
    days: { [today]: day },
  };
  return new ActivityProgress(state);
}

function remoteShard(): ActivityShard {
  return {
    version: ACTIVITY_LEDGER_VERSION,
    deviceId: 'device-b',
    updatedAt: now,
    days: {
      [today]: { inserted: 200, deleted: 0, maintenance: 0, todos: 2, blocks: 2 },
    },
  };
}

function host(activity: ActivityProgress) {
  let renders = 0;
  const value: ActivityLedgerHost = {
    name: 'gamify-for-siyuan',
    storeKey: 'activity-flow-test',
    testMode: false,
    disposed: false,
    active: true,
    activity,
    render: () => {
      renders++;
    },
  };
  return { value, renders: () => renders };
}

test('activity ledger flow merges shards and writes the local device snapshot', async () => {
  const written: ActivityShard[] = [];
  const fixture = host(localActivity());
  const flow = new ActivityLedgerFlow(fixture.value, () => ({
    readAll: async () => [remoteShard()],
    write: async (shard) => {
      written.push(shard);
    },
  }));
  await flow.initialize();
  assert.equal(fixture.value.activityLedger?.devices, 2);
  assert.equal(fixture.value.activityLedger?.days[today].inserted, 300);
  assert.equal(fixture.value.activityLedger?.days[today].todos, 3);
  assert.equal(written.length, 1);
  assert.equal(written[0].days[today].inserted, 100);
  assert.ok(fixture.renders() > 0);
  flow.stop();
});

test('activity ledger flow falls back to local data when the directory cannot be read', async () => {
  const fixture = host(localActivity());
  const flow = new ActivityLedgerFlow(fixture.value, () => ({
    readAll: async () => {
      throw new Error('readDir unavailable');
    },
    write: async () => {
      throw new Error('putFile unavailable');
    },
  }));
  await flow.initialize();
  assert.equal(fixture.value.activityLedger?.source, 'local');
  assert.equal(fixture.value.activityLedger?.days[today].inserted, 100);
  fixture.value.disposed = true;
  flow.stop();
});

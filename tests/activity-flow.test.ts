import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activityFlow,
  activityFlowFromDays,
} from '../src/features/progress/domain/ActivityFlow.js';
import { calendarDay, newProgress } from '../src/features/progress/domain/TodoProgress.js';
import type { ActivityDay, ActivityState } from '../src/features/progress/domain/types.js';

const now = new Date(2026, 11, 6, 12).getTime();
const day = (inserted: number, blocks = 0, maintenance = 0): ActivityDay => ({
  inserted,
  deleted: 0,
  maintenance,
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

function stateWith(days: ActivityState['days']) {
  const state = newProgress();
  state.activity = {
    version: 1,
    editingBaseline: 400,
    maintenanceBaseline: 1,
    current: calendarDay(now),
    days,
  };
  return state;
}

test('activity flow starts calm without prior activity and never mutates progress', () => {
  const state = newProgress();
  const before = JSON.stringify(state);
  assert.deepEqual(activityFlow(state, now), {
    intensity: 0,
    richness: 0,
    depth: 0,
    completion: 0,
  });
  assert.equal(JSON.stringify(state), before);
});

test('today volume is compared with the existing editing baseline', () => {
  const today = calendarDay(now);
  const steady = activityFlow(stateWith({ [today]: day(400, 4) }), now);
  const abundant = activityFlow(stateWith({ [today]: day(1600, 12) }), now);
  assert.ok(steady.intensity > 0.3 && steady.intensity < 0.5);
  assert.ok(abundant.intensity > 0.8);
  assert.ok(abundant.richness > steady.richness);
});

test('long-term active days raise sediment richness beyond one busy day', () => {
  const today = calendarDay(now);
  const oneDay = activityFlow(stateWith({ [today]: day(400, 4) }), now);
  const days: ActivityState['days'] = { [today]: day(400, 4) };
  for (let index = 1; index < 30; index++) days[calendarDay(now - index * 86400000)] = day(120, 2);
  const steadyHistory = activityFlow(stateWith(days), now);
  assert.ok(steadyHistory.depth > oneDay.depth);
  assert.ok(steadyHistory.richness > oneDay.richness);
});

test('activity older than the history window does not inflate depth', () => {
  const today = calendarDay(now);
  const days: ActivityState['days'] = { [today]: day(0) };
  for (let index = 100; index < 130; index++)
    days[calendarDay(now - index * 86400000)] = day(400, 8);
  const flow = activityFlow(stateWith(days), now);
  assert.equal(flow.depth, 0);
  assert.equal(flow.intensity, 0);
});

test('merged device counts drive the same visual flow without local progress state', () => {
  const today = calendarDay(now);
  const flow = activityFlowFromDays(
    {
      [today]: { inserted: 1600, deleted: 0, maintenance: 0.5, todos: 2, blocks: 12 },
    },
    now,
  );
  assert.ok(flow.intensity > 0.8);
  assert.ok(flow.richness > 0);
  assert.ok(flow.depth > 0);
  assert.ok(flow.completion > 0);
});

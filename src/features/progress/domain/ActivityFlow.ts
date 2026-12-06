import { ACTIVITY_DEFAULTS } from './ActivityProgress.js';
import { localActivityDays } from './ActivityLedger.js';
import { calendarDay } from './TodoProgress.js';
import type { ActivityDayCounts, ProgressState } from './types.js';

const DAY_MS = 86400000;
const HISTORY_DAYS = 90;

export interface ActivityFlow {
  /** Relative amount of today's editing compared with the recent baseline. */
  intensity: number;
  /** Variety and breadth of the current day, softened by its block count. */
  richness: number;
  /** Slow accumulation of active days, used to grow the long-term sediment. */
  depth: number;
  /** Relative contribution of confirmed Todo completions; adds a warm accent. */
  completion: number;
}

const emptyFlow = (): ActivityFlow => ({ intensity: 0, richness: 0, depth: 0, completion: 0 });

function clamp01(value: number) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

// A logarithmic scale keeps a single busy day from becoming a permanent
// maximum, while still showing strong differences near the baseline.
function logScale(value: number, fullAt: number) {
  return clamp01(Math.log1p(Math.max(0, value)) / Math.log1p(fullAt));
}

function isActive(day: ActivityDayCounts) {
  return day.inserted + day.deleted > 0 || day.maintenance > 0 || day.blocks > 0;
}

function dateFromKey(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function historyBaseline(days: Record<string, ActivityDayCounts>, now: number) {
  const today = calendarDay(now);
  const cutoff = calendarDay(now - HISTORY_DAYS * DAY_MS);
  const keys = Object.keys(days)
    .filter((key) => key >= cutoff && key < today)
    .sort();
  if (!keys.length) return ACTIVITY_DEFAULTS.initialEditing;

  const todayDate = new Date(now);
  todayDate.setHours(0, 0, 0, 0);
  const cursor = dateFromKey(keys[0]);
  let baseline = ACTIVITY_DEFAULTS.initialEditing;
  while (cursor < todayDate) {
    const key = calendarDay(cursor);
    const day = days[key];
    const volume = day ? day.inserted + day.deleted : 0;
    baseline = (1 - ACTIVITY_DEFAULTS.alpha) * baseline + ACTIVITY_DEFAULTS.alpha * volume;
    cursor.setDate(cursor.getDate() + 1);
  }
  return Math.max(ACTIVITY_DEFAULTS.minimumEditing, baseline);
}

/**
 * Derive a slow visual signal from device-neutral daily counts. This is pure:
 * reading the signal or drawing the band never advances a day, queues a reward
 * or otherwise mutates progress.
 */
export function activityFlowFromDays(
  days: Record<string, ActivityDayCounts>,
  now = Date.now(),
): ActivityFlow {
  const today = calendarDay(now);
  const day = days[today];
  const volume = day ? day.inserted + day.deleted : 0;
  const blocks = day?.blocks ?? 0;
  const maintenance = day?.maintenance ?? 0;
  const todos = day?.todos ?? 0;
  const target = historyBaseline(days, now);
  const cutoff = calendarDay(now - HISTORY_DAYS * DAY_MS);
  let activeDays = 0;
  for (const [key, entry] of Object.entries(days)) {
    if (key < cutoff || key > today) continue;
    if (isActive(entry)) activeDays++;
  }

  const intensity = logScale(volume / target, 6);
  const breadth = logScale(blocks, 12);
  const maintenanceShare = logScale(maintenance, 2);
  const completion = logScale(todos, 4);
  const depth = logScale(activeDays, 60);
  const richness = clamp01(0.55 * depth + 0.3 * breadth + 0.15 * maintenanceShare);
  return { intensity, richness, depth, completion };
}

export function activityFlow(state: ProgressState, now = Date.now()): ActivityFlow {
  return state.activity ? activityFlowFromDays(localActivityDays(state, now), now) : emptyFlow();
}

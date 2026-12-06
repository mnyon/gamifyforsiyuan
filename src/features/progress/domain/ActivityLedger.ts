import type { ActivityDayCounts, ProgressState } from './types.js';
import { calendarDay } from './TodoProgress.js';

const DAY_MS = 86400000;
export const ACTIVITY_LEDGER_VERSION = 1;
export const ACTIVITY_LEDGER_DAYS = 365;

export interface ActivityShard {
  version: 1;
  deviceId: string;
  updatedAt: number;
  days: Record<string, ActivityDayCounts>;
}

export interface ActivityLedgerSnapshot {
  days: Record<string, ActivityDayCounts>;
  devices: number;
  updatedAt: number;
  source: 'shared' | 'local';
}

function isDayKey(value: string, earliest: string, latest: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= earliest && value <= latest;
}

function addCounts(target: ActivityDayCounts, source: ActivityDayCounts) {
  target.inserted += source.inserted;
  target.deleted += source.deleted;
  target.maintenance += source.maintenance;
  target.todos += source.todos;
  target.blocks += source.blocks;
}

function maxCounts(target: ActivityDayCounts, source: ActivityDayCounts) {
  return {
    inserted: Math.max(target.inserted, source.inserted),
    deleted: Math.max(target.deleted, source.deleted),
    maintenance: Math.max(target.maintenance, source.maintenance),
    todos: Math.max(target.todos, source.todos),
    blocks: Math.max(target.blocks, source.blocks),
  };
}

/** Convert the local reward activity into the compact, device-neutral shard form. */
export function localActivityDays(
  state: ProgressState,
  now = Date.now(),
): Record<string, ActivityDayCounts> {
  const activity = state.activity;
  if (!activity) return {};
  const latest = calendarDay(now);
  const earliest = calendarDay(now - ACTIVITY_LEDGER_DAYS * DAY_MS);
  const days: Record<string, ActivityDayCounts> = {};
  for (const [key, day] of Object.entries(activity.days)) {
    if (!isDayKey(key, earliest, latest)) continue;
    const blocks = Object.keys(day.blocks).length;
    const todos = day.todos ?? 0;
    if (day.inserted + day.deleted + day.maintenance + todos === 0 && blocks === 0) continue;
    days[key] = {
      inserted: day.inserted,
      deleted: day.deleted,
      maintenance: day.maintenance,
      todos,
      blocks,
    };
  }
  return days;
}

export function createLocalShard(
  deviceId: string,
  state: ProgressState,
  now = Date.now(),
): ActivityShard {
  return {
    version: ACTIVITY_LEDGER_VERSION,
    deviceId,
    updatedAt: now,
    days: localActivityDays(state, now),
  };
}

export function localActivitySnapshot(
  state: ProgressState,
  now = Date.now(),
): ActivityLedgerSnapshot {
  return mergeActivityShards([createLocalShard('local', state, now)], now, 'local');
}

/**
 * Merge shards by device ownership and then by day. Duplicate shards from the
 * same device are combined with max, so an older sync copy can never double
 * count the device. Different devices are summed because their effort is
 * independent.
 */
export function mergeActivityShards(
  shards: readonly ActivityShard[],
  now = Date.now(),
  source: ActivityLedgerSnapshot['source'] = 'shared',
): ActivityLedgerSnapshot {
  const latest = calendarDay(now);
  const earliest = calendarDay(now - ACTIVITY_LEDGER_DAYS * DAY_MS);
  const byDevice = new Map<string, ActivityShard>();
  for (const shard of shards) {
    if (shard.version !== ACTIVITY_LEDGER_VERSION || !shard.deviceId) continue;
    const previous = byDevice.get(shard.deviceId);
    const days: Record<string, ActivityDayCounts> = {};
    for (const [key, counts] of Object.entries(previous?.days ?? {})) days[key] = { ...counts };
    for (const [key, counts] of Object.entries(shard.days)) {
      if (!isDayKey(key, earliest, latest)) continue;
      const existing = previous?.days[key];
      days[key] = existing ? maxCounts(existing, counts) : { ...counts };
    }
    byDevice.set(shard.deviceId, {
      version: ACTIVITY_LEDGER_VERSION,
      deviceId: shard.deviceId,
      updatedAt: Math.max(previous?.updatedAt ?? 0, shard.updatedAt),
      days,
    });
  }

  const days: Record<string, ActivityDayCounts> = {};
  let updatedAt = 0;
  for (const shard of byDevice.values()) {
    updatedAt = Math.max(updatedAt, shard.updatedAt);
    for (const [key, counts] of Object.entries(shard.days)) {
      const target = (days[key] ||= {
        inserted: 0,
        deleted: 0,
        maintenance: 0,
        todos: 0,
        blocks: 0,
      });
      addCounts(target, counts);
    }
  }
  return { days, devices: byDevice.size, updatedAt, source };
}

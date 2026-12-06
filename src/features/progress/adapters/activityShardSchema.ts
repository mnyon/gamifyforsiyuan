import type { ActivityShard } from '../domain/ActivityLedger.js';
import { ACTIVITY_LEDGER_VERSION } from '../domain/ActivityLedger.js';

type ObjectValue = Record<string, unknown>;

function object(value: unknown): value is ObjectValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireValue(condition: unknown, field: string): asserts condition {
  if (!condition) throw new Error('活动分片格式不正确（' + field + '）');
}

const number = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
const integer = (value: unknown): value is number => number(value) && Number.isSafeInteger(value);

function date(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function entries(value: unknown, field: string): Array<[string, unknown]> {
  requireValue(object(value), field);
  const rows = Object.entries(value);
  requireValue(
    rows.every(([key]) => !['__proto__', 'constructor', 'prototype'].includes(key)),
    field,
  );
  return rows;
}

/** Activity is visual telemetry: malformed shards are rejected, never defaulted. */
export function parseActivityShard(value: unknown): ActivityShard {
  requireValue(object(value), 'document');
  requireValue(value.version === ACTIVITY_LEDGER_VERSION, 'version');
  requireValue(
    typeof value.deviceId === 'string' && /^[a-z0-9-]{8,80}$/i.test(value.deviceId),
    'deviceId',
  );
  requireValue(number(value.updatedAt), 'updatedAt');
  const days: ActivityShard['days'] = {};
  for (const [day, counts] of entries(value.days, 'days')) {
    requireValue(date(day), 'days.day');
    requireValue(object(counts), 'days.counts');
    requireValue(
      integer(counts.inserted) &&
        integer(counts.deleted) &&
        number(counts.maintenance) &&
        integer(counts.blocks),
      'days.counts',
    );
    requireValue(counts.todos === undefined || integer(counts.todos), 'days.todos');
    days[day] = {
      inserted: counts.inserted,
      deleted: counts.deleted,
      maintenance: counts.maintenance,
      todos: counts.todos ?? 0,
      blocks: counts.blocks,
    };
  }
  return { ...value, days } as ActivityShard;
}

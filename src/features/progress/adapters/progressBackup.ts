import type { TaskRewardProgress } from '../../task/adapters/TaskRewardQueue.js';
import { parseProgress } from './progressSchema.js';

const FORMAT = 'gamify-progress-backup';
const FORMAT_VERSION = 1;
const CHECKSUM_PREFIX = 'fnv1a64:';
const CHECKSUM = /^fnv1a64:[0-9a-f]{16}$/;
const FIELDS = new Set(['format', 'formatVersion', 'generation', 'checksum', 'state']);
const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;

export interface ProgressBackup {
  format: typeof FORMAT;
  formatVersion: typeof FORMAT_VERSION;
  generation: number;
  checksum: string;
  state: TaskRewardProgress;
}

export class ProgressStorageCorruptError extends Error {
  constructor(message = '进度文件或备份已损坏，已停止读取以保护已有记录') {
    super(message);
    this.name = 'ProgressStorageCorruptError';
  }
}

export class ProgressStorageConflictError extends Error {
  constructor(message = '主进度文件与备份不一致，已停止读取以保护已有记录') {
    super(message);
    this.name = 'ProgressStorageConflictError';
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function canonicalValue(value: unknown, seen: Set<object>): string {
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new ProgressStorageCorruptError();
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new ProgressStorageCorruptError();
    seen.add(value);
    const text = '[' + value.map((item) => canonicalValue(item, seen)).join(',') + ']';
    seen.delete(value);
    return text;
  }
  if (record(value)) {
    if (seen.has(value)) throw new ProgressStorageCorruptError();
    seen.add(value);
    const fields = Object.keys(value)
      .sort()
      .filter((key) => value[key] !== undefined)
      .map((key) => JSON.stringify(key) + ':' + canonicalValue(value[key], seen));
    seen.delete(value);
    return '{' + fields.join(',') + '}';
  }
  throw new ProgressStorageCorruptError();
}

/** Non-authentic corruption checksum. Format validation and read-back checks remain authoritative. */
export function progressChecksum(state: TaskRewardProgress): string {
  const bytes = new TextEncoder().encode(canonicalValue(state, new Set()));
  let hash = FNV_OFFSET;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = BigInt.asUintN(64, hash * FNV_PRIME);
  }
  return CHECKSUM_PREFIX + hash.toString(16).padStart(16, '0');
}

export function createProgressBackup(
  state: TaskRewardProgress,
  generation: number,
): ProgressBackup {
  if (!Number.isSafeInteger(generation) || generation <= 0)
    throw new ProgressStorageCorruptError('进度备份代数不正确');
  const parsed = parseProgress(state);
  return {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    generation,
    checksum: progressChecksum(parsed),
    state: parsed,
  };
}

export function parseProgressBackup(value: unknown): ProgressBackup {
  if (
    !record(value) ||
    Object.keys(value).some((key) => !FIELDS.has(key)) ||
    value.format !== FORMAT ||
    value.formatVersion !== FORMAT_VERSION ||
    !Number.isSafeInteger(value.generation) ||
    (value.generation as number) <= 0 ||
    typeof value.checksum !== 'string' ||
    !CHECKSUM.test(value.checksum)
  )
    throw new ProgressStorageCorruptError();

  let state: TaskRewardProgress;
  try {
    state = parseProgress(value.state);
  } catch {
    throw new ProgressStorageCorruptError();
  }
  const checksum = progressChecksum(state);
  if (checksum !== value.checksum) throw new ProgressStorageCorruptError();
  return {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    generation: value.generation as number,
    checksum,
    state,
  };
}

/** A restored `sending` reward may already have reached Habitica, so require manual reconciliation. */
export function recoverProgressBackup(backup: ProgressBackup): TaskRewardProgress {
  return {
    ...backup.state,
    rewards: backup.state.rewards.map((reward) =>
      reward.status === 'sending' ? { ...reward, status: 'uncertain' as const } : reward,
    ),
  };
}

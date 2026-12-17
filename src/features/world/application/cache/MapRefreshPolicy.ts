import type { MapFingerprint } from './MapFingerprint.js';

/** Automatic refreshes are deliberately slower than note edits. */
export const MAP_REFRESH_COOLDOWN_MS = 10 * 60_000;
export const MAP_STRUCTURAL_LARGE_DELAY_MS = 5_000;
export const MAP_STRUCTURAL_SMALL_DELAY_MS = 60_000;
export const MAP_CONTENT_DELAY_MS = 5 * 60_000;
export const MAP_CONTENT_CADENCE_MS = 24 * 60 * 60_000;

export const MAP_LARGE_PAGE_DELTA = 20;
export const MAP_LARGE_PAGE_RATIO = 0.05;
export const MAP_LARGE_REFERENCE_DELTA = 20;
export const MAP_LARGE_REFERENCE_RATIO = 0.1;
export const MAP_LARGE_TAG_DELTA = 20;
export const MAP_LARGE_ASSET_DELTA = 20;

export type MapChangeKind =
  'unchanged' | 'content' | 'structural-small' | 'structural-large' | 'unknown';

export interface MapChange {
  kind: MapChangeKind;
  pageDelta: number;
  referenceDelta: number;
  tagDelta: number;
  assetDelta: number;
  notebookChanged: boolean;
}

export type MapRefreshReason =
  | 'unchanged'
  | 'content-current'
  | 'content-stale'
  | 'structural-small'
  | 'structural-large'
  | 'options-changed'
  | 'unknown'
  | 'manual';

export interface MapRefreshPlan {
  action: 'none' | 'schedule' | 'immediate';
  delayMs: number;
  change: MapChange;
  reason: MapRefreshReason;
}

export interface MapRefreshContext {
  now: number;
  lastRefreshedAt?: number;
  manual?: boolean;
  /** Seed, canvas, map mode or layout identity changed even if notes did not. */
  optionsChanged?: boolean;
}

const UNKNOWN: MapChange = {
  kind: 'unknown',
  pageDelta: 0,
  referenceDelta: 0,
  tagDelta: 0,
  assetDelta: 0,
  notebookChanged: false,
};

function delta(current: number, previous: number): number {
  return Math.abs(current - previous);
}

function ratio(value: number, total: number): number {
  return total > 0 ? value / total : value > 0 ? 1 : 0;
}

export function classifyMapChange(previous?: MapFingerprint, current?: MapFingerprint): MapChange {
  if (!previous || !current) return UNKNOWN;
  if (previous.structuralDigest === current.structuralDigest) {
    return {
      kind: previous.contentDigest === current.contentDigest ? 'unchanged' : 'content',
      pageDelta: 0,
      referenceDelta: 0,
      tagDelta: 0,
      assetDelta: 0,
      notebookChanged: false,
    };
  }

  const pageDelta = delta(current.pageCount, previous.pageCount);
  const referenceDelta = delta(current.referenceCount, previous.referenceCount);
  const tagDelta = delta(current.tagEntries, previous.tagEntries);
  const assetDelta = delta(current.assetEntries, previous.assetEntries);
  const notebookChanged = previous.notebookDigest !== current.notebookDigest;
  const large =
    notebookChanged ||
    pageDelta >= MAP_LARGE_PAGE_DELTA ||
    ratio(pageDelta, previous.pageCount) >= MAP_LARGE_PAGE_RATIO ||
    referenceDelta >= MAP_LARGE_REFERENCE_DELTA ||
    ratio(referenceDelta, previous.referenceCount) >= MAP_LARGE_REFERENCE_RATIO ||
    tagDelta >= MAP_LARGE_TAG_DELTA ||
    assetDelta >= MAP_LARGE_ASSET_DELTA;
  return {
    kind: large ? 'structural-large' : 'structural-small',
    pageDelta,
    referenceDelta,
    tagDelta,
    assetDelta,
    notebookChanged,
  };
}

function schedule(change: MapChange, delayMs: number, reason: MapRefreshReason): MapRefreshPlan {
  return { action: 'schedule', delayMs, change, reason };
}

/**
 * Decide when the map should be rebuilt. A tiny body edit changes only the
 * content digest and is kept until the daily content cadence; structural
 * changes are batched behind a cooldown and an idle delay.
 */
export function planMapRefresh(
  previous: MapFingerprint | undefined,
  current: MapFingerprint | undefined,
  context: MapRefreshContext,
): MapRefreshPlan {
  const change = classifyMapChange(previous, current);
  if (context.manual) {
    return { action: 'immediate', delayMs: 0, change, reason: 'manual' };
  }
  if (context.optionsChanged) {
    return schedule(change, MAP_STRUCTURAL_LARGE_DELAY_MS, 'options-changed');
  }
  if (!previous || !current || change.kind === 'unknown') {
    return schedule(change, MAP_STRUCTURAL_LARGE_DELAY_MS, 'unknown');
  }
  if (change.kind === 'unchanged') {
    return { action: 'none', delayMs: 0, change, reason: 'unchanged' };
  }

  const last = context.lastRefreshedAt ?? 0;
  const cooldownRemaining = Math.max(0, last + MAP_REFRESH_COOLDOWN_MS - context.now);
  if (change.kind === 'content') {
    if (context.now - last < MAP_CONTENT_CADENCE_MS) {
      return { action: 'none', delayMs: 0, change, reason: 'content-current' };
    }
    return schedule(change, Math.max(cooldownRemaining, MAP_CONTENT_DELAY_MS), 'content-stale');
  }
  if (change.kind === 'structural-small') {
    return schedule(
      change,
      Math.max(cooldownRemaining, MAP_STRUCTURAL_SMALL_DELAY_MS),
      'structural-small',
    );
  }
  return schedule(change, MAP_STRUCTURAL_LARGE_DELAY_MS, 'structural-large');
}

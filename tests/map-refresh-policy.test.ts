import test from 'node:test';
import assert from 'node:assert/strict';
import type { MapFingerprint } from '../src/features/world/application/cache/MapFingerprint.js';
import {
  MAP_CONTENT_DELAY_MS,
  MAP_STRUCTURAL_LARGE_DELAY_MS,
  MAP_STRUCTURAL_SMALL_DELAY_MS,
  classifyMapChange,
  planMapRefresh,
} from '../src/features/world/application/cache/MapRefreshPolicy.js';

function fingerprint(overrides: Partial<MapFingerprint> = {}): MapFingerprint {
  return {
    pageCount: 100,
    referenceCount: 30,
    notebookDigest: 'nb111111',
    structuralDigest: 'st111111',
    contentDigest: 'ct111111',
    minId: '20260101000000-0000001',
    maxId: '20260101000000-0000100',
    tagEntries: 10,
    assetEntries: 5,
    updatedTotal: '1000',
    updatedMin: '20260101000000',
    updatedMax: '20260201000000',
    titleChars: 500,
    pathChars: 800,
    ...overrides,
  };
}

test('a body-only edit keeps the current map until the content cadence', () => {
  const previous = fingerprint();
  const current = fingerprint({ contentDigest: 'ct222222', updatedTotal: '2000' });
  const now = 10_000_000;
  const plan = planMapRefresh(previous, current, {
    now,
    lastRefreshedAt: now - 60 * 60_000,
  });
  assert.equal(classifyMapChange(previous, current).kind, 'content');
  assert.equal(plan.action, 'none');
  assert.equal(plan.reason, 'content-current');
});

test('stale content is refreshed after a quiet delay, not immediately', () => {
  const previous = fingerprint();
  const current = fingerprint({ contentDigest: 'ct222222' });
  const now = 100_000_000;
  const plan = planMapRefresh(previous, current, {
    now,
    lastRefreshedAt: now - 25 * 60 * 60_000,
  });
  assert.equal(plan.action, 'schedule');
  assert.equal(plan.reason, 'content-stale');
  assert.ok(plan.delayMs >= MAP_CONTENT_DELAY_MS);
});

test('small structural changes wait for an idle minute', () => {
  const previous = fingerprint();
  const current = fingerprint({
    pageCount: 101,
    maxId: '20260101000000-0000101',
    structuralDigest: 'st222222',
  });
  const now = 100_000_000;
  const plan = planMapRefresh(previous, current, {
    now,
    lastRefreshedAt: now - 60 * 60_000,
  });
  assert.equal(plan.action, 'schedule');
  assert.equal(plan.reason, 'structural-small');
  assert.equal(plan.delayMs, MAP_STRUCTURAL_SMALL_DELAY_MS);
});

test('large structural changes refresh soon even after a recent map', () => {
  const previous = fingerprint();
  const current = fingerprint({
    pageCount: 200,
    structuralDigest: 'st333333',
  });
  const now = 100_000_000;
  const fresh = planMapRefresh(previous, current, {
    now,
    lastRefreshedAt: now - 60 * 60_000,
  });
  assert.equal(fresh.reason, 'structural-large');
  assert.equal(fresh.delayMs, MAP_STRUCTURAL_LARGE_DELAY_MS);

  const recent = planMapRefresh(previous, current, {
    now,
    lastRefreshedAt: now - 60_000,
  });
  assert.equal(recent.action, 'schedule');
  assert.equal(recent.delayMs, MAP_STRUCTURAL_LARGE_DELAY_MS);
});

test('manual refresh is immediate and unknown builds are scheduled', () => {
  const current = fingerprint();
  const manual = planMapRefresh(undefined, current, { now: 1, manual: true });
  assert.equal(manual.action, 'immediate');
  const unknown = planMapRefresh(undefined, current, { now: 1 });
  assert.equal(unknown.action, 'schedule');
  assert.equal(unknown.reason, 'unknown');
});

test('a seed, mode or layout change refreshes even when notes are unchanged', () => {
  const previous = fingerprint();
  const current = fingerprint();
  const plan = planMapRefresh(previous, current, {
    now: 100_000_000,
    lastRefreshedAt: 99_000_000,
    optionsChanged: true,
  });
  assert.equal(plan.action, 'schedule');
  assert.equal(plan.reason, 'options-changed');
  assert.equal(plan.delayMs, MAP_STRUCTURAL_LARGE_DELAY_MS);
});

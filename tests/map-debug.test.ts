import assert from 'node:assert/strict';
import test from 'node:test';
import { mapDebug, type MapDebugDetail } from '../src/presentation/MapDebug.js';

test('map debug records only explicitly sanitized fields', () => {
  const originalDebug = console.debug;
  const lines: string[] = [];
  console.debug = ((...values: unknown[]) => {
    lines.push(values.map(String).join(' '));
  }) as typeof console.debug;
  try {
    const unsafe = {
      hit: true,
      targetKind: 'page',
      durationMs: 238,
      pages: 12,
      pageId: '20261211000000-private-page',
      title: 'Private note title',
      tags: ['private-tag'],
      seed: 918273645,
      error: new Error('raw private error'),
    } as unknown as MapDebugDetail;

    mapDebug('open-note', unsafe);

    assert.equal(lines.length, 1);
    assert.equal(
      lines[0],
      '[gamify-map] open-note {"durationMs":238,"pages":12,"hit":true,"targetKind":"page"}',
    );
    assert.doesNotMatch(lines[0], /private|20261211000000|918273645|raw/i);
    const globalLog = (globalThis as { __gamifyMapLog?: string[] }).__gamifyMapLog;
    assert.equal(globalLog?.at(-1), lines[0]);
  } finally {
    console.debug = originalDebug;
  }
});

test('map debug drops an event name outside the declared set', () => {
  const originalDebug = console.debug;
  const lines: string[] = [];
  console.debug = ((...values: unknown[]) => {
    lines.push(values.map(String).join(' '));
  }) as typeof console.debug;
  try {
    mapDebug('note-title:private' as Parameters<typeof mapDebug>[0], {
      hit: true,
    });
    assert.equal(lines[0], '[gamify-map] unknown {"hit":true}');
  } finally {
    console.debug = originalDebug;
  }
});

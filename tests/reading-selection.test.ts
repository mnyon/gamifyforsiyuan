import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReadingCandidates,
  buildReadingItems,
  cafeCharacterWeights,
  pickWeighted,
  selectMapItems,
} from '../src/features/story/domain/ReadingSelection.js';
import type { NoteSignal } from '../src/features/story/domain/ReadingSignal.js';

const signal = (overrides: Partial<NoteSignal>): NoteSignal => ({
  pageId: 'page',
  path: '/notes/page',
  updatedAt: 1,
  blockCount: 0,
  headingCount: 0,
  tableCount: 0,
  imageCount: 0,
  characters: 0,
  emotionTerms: 0,
  emotionHits: 0,
  ...overrides,
});

test('character selectors expose structure, emotion, sparse and long-note candidates', () => {
  const signals = [
    signal({ pageId: 'structure', blockCount: 120, headingCount: 0, characters: 1800 }),
    signal({
      pageId: 'emotion',
      blockCount: 12,
      characters: 900,
      emotionTerms: 3,
      emotionHits: 5,
    }),
    signal({ pageId: 'sparse', blockCount: 2, imageCount: 2, tableCount: 1 }),
    signal({ pageId: 'long', blockCount: 20, characters: 8000 }),
  ];

  const partner = buildReadingItems(signals, 'trail-partner');
  assert.equal(partner[0]?.pageId, 'long');
  assert.equal(partner[0]?.reason, 'long-note');
  assert.ok(partner.some(({ reason }) => reason === 'structure-gap'));
  assert.equal(buildReadingItems(signals, 'cafe-regular')[0]?.reason, 'emotional');
  assert.equal(buildReadingItems(signals, 'map-visitor')[0]?.reason, 'sparse');

  const candidates = buildReadingCandidates(signals);
  assert.equal(candidates['cafe-regular'].length, 3);
  assert.equal(candidates['map-visitor'].length, 2);
  assert.equal(candidates['trail-partner'].length, 3);
});

test('template and index pages never become reading items', () => {
  const candidates = buildReadingCandidates([
    signal({ pageId: 'template', path: '/template/daily', blockCount: 2 }),
    signal({ pageId: 'index', path: '/Index', blockCount: 100 }),
    signal({ pageId: 'valid', path: '/Notes/Episode', blockCount: 2 }),
  ]);
  assert.deepEqual(
    candidates['map-visitor'].map(({ pageId }) => pageId),
    ['valid'],
  );
});

test('cafe weights keep a sixty percent baseline and apply time-of-day bias', () => {
  const zero = {
    'cafe-regular': [
      { id: 'a', characterId: 'cafe-regular', pageId: 'a', reason: 'recent', score: 0 },
    ],
    'map-visitor': [
      { id: 'b', characterId: 'map-visitor', pageId: 'b', reason: 'recent', score: 0 },
    ],
    'trail-partner': [
      { id: 'c', characterId: 'trail-partner', pageId: 'c', reason: 'recent', score: 0 },
    ],
  } as const;
  const afternoon = cafeCharacterWeights(zero, 'afternoon');
  assert.ok(Math.abs(afternoon['cafe-regular'] / 1 - 0.6) < 1e-9);
  assert.ok(Math.abs(afternoon['map-visitor'] / 1 - 0.2) < 1e-9);
  assert.ok(Math.abs(afternoon['trail-partner'] / 1 - 0.2) < 1e-9);

  const night = cafeCharacterWeights(zero, 'night');
  assert.ok(night['cafe-regular'] > afternoon['cafe-regular']);
  const dawn = cafeCharacterWeights(zero, 'dawn');
  assert.ok(dawn['map-visitor'] > afternoon['map-visitor']);
});

test('weighted selection produces the requested sixty percent baseline over many draws', () => {
  let seed = 123456789;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  let girls = 0;
  for (let index = 0; index < 20_000; index++) {
    const selected = pickWeighted(['girl', 'sheep', 'partner'], [0.6, 0.2, 0.2], random);
    if (selected === 'girl') girls++;
  }
  assert.ok(girls / 20_000 > 0.58 && girls / 20_000 < 0.62);
});

test('map items include all three characters and avoid duplicate pages', () => {
  const candidates = buildReadingCandidates([
    signal({ pageId: 'a', blockCount: 120, headingCount: 0, characters: 3000 }),
    signal({ pageId: 'b', blockCount: 2, imageCount: 1 }),
    signal({ pageId: 'c', blockCount: 20, characters: 7000 }),
  ]);
  const items = selectMapItems(candidates, () => 0);
  assert.deepEqual(Object.keys(items).sort(), ['cafe-regular', 'map-visitor', 'trail-partner']);
  const pages = Object.values(items).map((item) => item?.pageId);
  assert.equal(new Set(pages).size, pages.length);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReadingItems,
  selectReadingItem,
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

test('the window regular favors emotional notes and can recommend structural or visual notes', () => {
  const items = buildReadingItems([
    signal({ pageId: 'structure', blockCount: 120, characters: 1800 }),
    signal({ pageId: 'emotion', blockCount: 12, characters: 900, emotionTerms: 3, emotionHits: 5 }),
    signal({ pageId: 'visual', blockCount: 2, imageCount: 6, tableCount: 4 }),
    signal({ pageId: 'sparse', blockCount: 2 }),
  ]);
  assert.deepEqual(
    items.map(({ pageId, reason }) => [pageId, reason]),
    [
      ['emotion', 'emotional'],
      ['structure', 'structure-gap'],
      ['visual', 'visual-density'],
    ],
  );
  assert.ok(items.every(({ characterId }) => characterId === 'cafe-regular'));
  assert.equal(selectReadingItem(items, () => 0)?.pageId, 'emotion');
  assert.equal(selectReadingItem(items, () => 0.99)?.pageId, 'visual');
});

test('template and index pages never become reading items', () => {
  const items = buildReadingItems(
    ['/template/daily', '/Index', '/Notes/Episode'].map((path) =>
      signal({ pageId: path, path, blockCount: 120, characters: 1800 }),
    ),
  );
  assert.deepEqual(
    items.map(({ pageId }) => pageId),
    ['/Notes/Episode'],
  );
});

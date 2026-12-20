import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_STORY_CONTENT } from '../src/features/story/application/DefaultStoryContent.js';
import {
  compileBackground,
  findPixelBackground,
  pixelBackgrounds,
} from '../src/features/story/application/PixelBackgrounds.js';
import { parseStoryContent } from '../src/features/story/application/ParseStoryContent.js';
import { Story } from '../src/features/story/application/Story.js';
import type { StoryContent } from '../src/features/story/application/StoryContent.js';
import {
  compilePixelBackground,
  validatePixelBackground,
  type PixelBackground,
} from '../src/features/story/domain/PixelBackground.js';
import { EMPTY_STORY_PROGRESS } from '../src/features/story/domain/StoryProgress.js';

function draft(): StoryContent {
  return structuredClone(DEFAULT_STORY_CONTENT);
}

function store() {
  let progress = EMPTY_STORY_PROGRESS;
  return {
    read: () => progress,
    update: async (change: (current: typeof progress) => typeof progress) => {
      progress = change(progress);
    },
  };
}

test('production registry exposes the validated rainy-night cafe background', () => {
  assert.deepEqual(
    pixelBackgrounds.map(({ id }) => id),
    ['cafe-night'],
  );
  const background = findPixelBackground('cafe-night');
  assert.ok(background);
  assert.equal(background.width, 480);
  assert.equal(background.height, 270);
  assert.equal(validatePixelBackground(background), undefined);
  assert.equal(findPixelBackground('cafe-ghost'), undefined);
  assert.throws(() => compileBackground('cafe-ghost'), /找不到代码背景/);
});

test('compiling the cafe background covers the whole canvas with in-bounds runs', () => {
  const background = findPixelBackground('cafe-night')!;
  const compiled = compilePixelBackground(background);
  assert.equal(compiled.width, 480);
  assert.equal(compiled.height, 270);
  assert.ok(compiled.fills.length >= 48 && compiled.fills.length <= 64);
  let pixels = 0;
  for (const { fill, path } of compiled.fills) {
    assert.match(fill, /^#[0-9a-f]{6}$/i);
    for (const [, x, y, width] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-?\d+z/g)) {
      assert.ok(Number(x) + Number(width) <= 480);
      assert.ok(Number(y) < 270);
      pixels += Number(width);
    }
  }
  assert.equal(pixels, 480 * 270);
});

test('background validation rejects malformed matrices and missing palette roles', () => {
  const base = findPixelBackground('cafe-night')!;
  const shortRow: PixelBackground = {
    ...base,
    rows: base.rows.map((row, y) => (y === 3 ? row.slice(0, -1) : row)),
  };
  assert.throws(() => validatePixelBackground(shortRow), /宽度应为 480/);
  const unknownGlyph: PixelBackground = {
    ...base,
    rows: base.rows.map((row, y) => (y === 0 ? '€' + row.slice(1) : row)),
  };
  assert.throws(() => validatePixelBackground(unknownGlyph), /未知字符/);
  const missingPalette: PixelBackground = { ...base, palette: {} };
  assert.throws(() => validatePixelBackground(missingPalette), /缺少字符/);
  const wrongHeight: PixelBackground = { ...base, rows: base.rows.slice(1) };
  assert.throws(() => validatePixelBackground(wrongHeight), /应有 270 行/);
});

test('story content accepts code backgrounds and keeps legacy PNG names', () => {
  assert.deepEqual(DEFAULT_STORY_CONTENT.cafe.background, { background: 'cafe-night' });
  assert.deepEqual(parseStoryContent(draft()).cafe.background, { background: 'cafe-night' });

  const legacy = draft();
  legacy.cafe.background = 'story-cafe.png';
  assert.equal(parseStoryContent(legacy).cafe.background, 'story-cafe.png');

  const unknown = draft();
  unknown.cafe.background = { background: 'cafe-ghost' };
  assert.throws(() => parseStoryContent(unknown), /cafe\.background.*找不到代码背景/);

  const extraKey = draft();
  extraKey.cafe.background = { background: 'cafe-night', asset: 'story-cafe.png' } as never;
  assert.throws(() => parseStoryContent(extraKey), /代码背景只接受 background/);
});

test('the cafe room projects the authored background reference', () => {
  const story = new Story(store(), DEFAULT_STORY_CONTENT);
  assert.deepEqual(story.room().background, { background: 'cafe-night' });
  const legacy = draft();
  legacy.cafe.background = 'story-cafe.png';
  const legacyStory = new Story(store(), parseStoryContent(legacy));
  assert.equal(legacyStory.room().background, 'story-cafe.png');
});

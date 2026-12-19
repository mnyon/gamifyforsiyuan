import test from 'node:test';
import assert from 'node:assert/strict';
import { Story } from '../src/features/story/application/Story.js';
import { DEFAULT_STORY_CONTENT } from '../src/features/story/application/DefaultStoryContent.js';
import type { StoryProgress } from '../src/features/story/domain/StoryProgress.js';
import type { CafePresence } from '../src/features/story/domain/ReadingPresence.js';

function store(initial: StoryProgress) {
  let progress = initial;
  return {
    read: () => progress,
    update: async (change: (current: StoryProgress) => StoryProgress) => {
      progress = change(progress);
    },
  };
}

const invited: StoryProgress = {
  encounters: {
    'map-visitor': { anchorPageId: 'anchor', pageId: 'page', reported: false },
  },
  completedConversations: [],
};

const presence = (
  characterId: CafePresence['characterId'],
  pageId = 'recommended',
): CafePresence => ({
  slotKey: '2026-12-13:dawn',
  characterId,
  item: {
    id: 'item',
    characterId,
    pageId,
    reason: 'structure-gap',
    score: 0.8,
  },
  selectedAt: 1,
  forced: false,
});

test('cafe presence projects one host and one reading item', () => {
  const story = new Story(store(invited), DEFAULT_STORY_CONTENT);
  const room = story.room(presence('map-visitor'));
  assert.deepEqual(
    room.guests.map(({ id }) => id),
    ['map-visitor'],
  );
  assert.equal(room.readingItem?.pageId, 'recommended');
  assert.deepEqual(room.props, []);

  const girl = story.room(presence('cafe-regular'));
  assert.deepEqual(
    girl.guests.map(({ id }) => id),
    ['cafe-regular'],
  );
});

test('reading-mode cafe dialogue never exposes legacy report choices', () => {
  const story = new Story(store(invited), DEFAULT_STORY_CONTENT);
  const map = story.talk('map-visitor');
  assert.ok(map?.choices.some(({ kind }) => kind === 'report-tidying'));

  const reading = story.talkReading('map-visitor');
  assert.equal(reading?.id, 'reading-sheep-by-the-table');
  assert.deepEqual(reading?.choices, []);
  assert.equal(reading?.agreement, undefined);
});

test('reading character visuals come from authored story content', () => {
  const story = new Story(store(invited), DEFAULT_STORY_CONTENT);
  const visuals = story.readingCharacters();
  assert.equal(visuals['cafe-regular'].name, '少女');
  assert.deepEqual(visuals['cafe-regular'].avatar, {
    character: 'cafe-regular',
    view: 'avatar',
  });
  assert.equal(visuals['map-visitor'].name, '羊女士');
  assert.equal(visuals['map-visitor'].avatar, 'story-sheep-avatar.png');
  assert.equal(visuals['trail-partner'].label, '查看旅伴');
});

test('cafe without a resolved presence keeps the legacy multi-guest projection', () => {
  const story = new Story(store(invited), DEFAULT_STORY_CONTENT);
  assert.deepEqual(
    story.room().guests.map(({ id }) => id),
    ['cafe-regular', 'map-visitor', 'trail-partner'],
  );
});

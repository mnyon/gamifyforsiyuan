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

test('cafe presence projects one host and leaves the reading invitation on the map', () => {
  const story = new Story(store(invited), DEFAULT_STORY_CONTENT);
  const room = story.room(presence('map-visitor'));
  assert.deepEqual(
    room.guests.map(({ id }) => id),
    ['map-visitor'],
  );
  assert.equal('readingItem' in room, false);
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

const reunited: StoryProgress = { ...invited, completedConversations: ['cafe-rain'] };

test('the reunion greeting follows the frozen day period and falls back at night', () => {
  const story = new Story(store(reunited), DEFAULT_STORY_CONTENT);
  const at = (period: string) =>
    story.talkReading('cafe-regular', {
      ...presence('cafe-regular'),
      slotKey: `2026-12-13:${period}`,
    });
  assert.equal(at('dawn')?.lines[0]?.id, 'dawn-wiped-seat');
  assert.equal(at('afternoon')?.lines[0]?.id, 'afternoon-rain-eases');
  assert.equal(at('dusk')?.lines[0]?.id, 'dusk-lamps-lit');
  assert.equal(at('night')?.lines[0]?.id, 'same-seat');
  assert.equal(story.talkReading('cafe-regular')?.lines[0]?.id, 'same-seat');
  for (const period of ['dawn', 'afternoon', 'dusk', 'night']) {
    const conversation = at(period);
    assert.ok(conversation?.choices.some(({ target }) => target === 'cafe-the-extra-cup'));
  }
});

test('a forced emotional visit greets with the authored interrupt dialogue', () => {
  const story = new Story(store(reunited), DEFAULT_STORY_CONTENT);
  const forced = story.talkReading('cafe-regular', {
    ...presence('cafe-regular'),
    forced: true,
  });
  assert.equal(forced?.id, 'cafe-interrupt');
  const sprite = forced?.lines[0]?.sprite;
  assert.ok(sprite && typeof sprite !== 'string');
  assert.equal(sprite.expression, 'surprised');
  const calm = story.talkReading('cafe-regular', presence('cafe-regular'));
  assert.notEqual(calm?.id, 'cafe-interrupt');
});

test('reading mode does not overlay legacy reunion props on the code background', () => {
  const story = new Story(store(reunited), DEFAULT_STORY_CONTENT);
  assert.deepEqual(story.room(presence('cafe-regular')).props, []);
  assert.ok(story.room().props.length > 0);
});

test('opening the map invitation adds the authored reading scene until it has been seen', async () => {
  const story = new Story(store(reunited), DEFAULT_STORY_CONTENT);
  const mapRead = {
    ...presence('cafe-regular'),
    regularMapReadingOpened: true,
  };
  const opened = story.talkReading('cafe-regular', mapRead);
  assert.equal(opened?.lines.at(-1)?.id, 'read-ack-remaining');
  const unopened = story.talkReading('cafe-regular', {
    ...presence('cafe-regular'),
    itemOpened: true,
  });
  assert.ok(unopened?.lines.every(({ id }) => id !== 'read-ack-remaining'));
  assert.ok(opened);
  await story.rememberReadingDialogue(opened);
  assert.ok(
    story
      .talkReading('cafe-regular', mapRead)
      ?.lines.every(({ id }) => id !== 'read-ack-remaining'),
  );
});

test('recent writing offers an optional topic that is remembered after the last line', async () => {
  const story = new Story(store(invited), DEFAULT_STORY_CONTENT);
  const girl = presence('cafe-regular');
  assert.equal(story.talkReading('cafe-regular', girl)?.writingTopic, undefined);
  const writing = { ...girl, hasRecentWriting: true };
  const topic = story.talkReading('cafe-regular', writing)?.writingTopic;
  assert.equal(topic?.dialogue.id, 'cafe-writing-the-first-line');
  assert.ok(topic);
  await story.rememberReadingDialogue(topic.dialogue);
  assert.equal(story.talkReading('cafe-regular', writing)?.writingTopic, undefined);
});

test('finishing the reunion offers one narration-only visit in place of the girl', async () => {
  const story = new Story(store(reunited), DEFAULT_STORY_CONTENT, () => ({
    guildCommissionCompleted: true,
    guildCompletedTypes: [],
  }));
  const girl = presence('cafe-regular');
  assert.equal((await story.enterReadingRoom(girl)).note, undefined);
  const reunion = await story.choose('cafe-regular', 'cafe-reunion-dawn', 'stay-dawn');
  await story.rememberReadingDialogue(reunion);
  const emptyVisit = await story.enterReadingRoom(girl);
  assert.deepEqual(emptyVisit.guests, []);
  assert.equal(emptyVisit.note, undefined);
  assert.equal(
    emptyVisit.narration,
    '窗边空着，灯还亮着。她像是刚离开不久，却把说好再等一会儿的那盏灯，一直留到了打烊。',
  );
  const later = await story.enterReadingRoom(girl);
  assert.equal(later.guests[0]?.id, 'cafe-regular');
  assert.equal(later.narration, undefined);
  assert.equal(later.note, undefined);
});

test('the window regular answers todo and tidy commissions in her own voice', () => {
  const story = new Story(store(reunited), DEFAULT_STORY_CONTENT, () => ({
    guildCommissionCompleted: true,
    guildCompletedTypes: ['todo', 'tidy'],
  }));
  const topics = story.talkReading('cafe-regular', presence('cafe-regular'))?.guildTopics;
  assert.deepEqual(
    topics?.map(({ dialogue }) => dialogue.id),
    ['guild-todo-by-the-window', 'guild-tidying-by-the-window'],
  );
});

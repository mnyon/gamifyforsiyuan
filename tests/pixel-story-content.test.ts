import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_STORY_CONTENT } from '../src/features/story/application/DefaultStoryContent.js';
import { parseStoryContent } from '../src/features/story/application/ParseStoryContent.js';
import { Story } from '../src/features/story/application/Story.js';
import {
  storyLayerVisual,
  type StoryContent,
} from '../src/features/story/application/StoryContent.js';
import { EMPTY_STORY_PROGRESS } from '../src/features/story/domain/StoryProgress.js';

function draft(): StoryContent {
  return structuredClone(DEFAULT_STORY_CONTENT);
}

test('default story routes every window regular visual through code references', () => {
  const content = DEFAULT_STORY_CONTENT;
  assert.deepEqual(content.cafe.regular.mapAvatar, {
    character: 'cafe-regular',
    view: 'avatar',
  });
  assert.deepEqual(storyLayerVisual(content.cafe.regular.art), {
    character: 'cafe-regular',
    pose: 'bust',
    expression: 'quiet',
  });
  assert.deepEqual(content.cafe.reunion.sprite, {
    character: 'cafe-regular',
    pose: 'bust',
    expression: 'smiling',
  });
  const regularSprites = content.dialogues.flatMap(({ lines }) =>
    lines.flatMap(({ sprite }) => (sprite && typeof sprite !== 'string' ? [sprite] : [])),
  );
  assert.ok(regularSprites.length >= 8);
  assert.ok(regularSprites.every(({ character }) => character === 'cafe-regular'));
  assert.deepEqual(content.cafe.regular.dialoguePortrait, {
    character: 'cafe-regular',
    pose: 'bust',
    expression: 'quiet',
  });
  const withoutDialoguePortrait = structuredClone(content);
  delete withoutDialoguePortrait.cafe.regular.dialoguePortrait;
  assert.doesNotMatch(JSON.stringify(withoutDialoguePortrait), /story-regular-/);
  // The other two characters still use legacy PNGs until their own code portraits land.
  assert.equal(typeof storyLayerVisual(content.sheep.guest.art), 'string');
  assert.equal(typeof content.partner.map.avatar, 'string');
});

test('story parser validates code references and rejects unknown or malformed visuals', () => {
  const unknownCharacter = draft();
  unknownCharacter.cafe.regular.art = {
    character: 'cafe-ghost',
    pose: 'seated',
    expression: 'quiet',
    x: 43,
    y: 24,
    width: 25,
  };
  assert.throws(
    () => parseStoryContent(unknownCharacter),
    /cafe\.regular\.art\.character.*找不到代码角色/,
  );

  const unknownPose = draft();
  unknownPose.cafe.regular.art = {
    character: 'cafe-regular',
    pose: 'walking',
    expression: 'quiet',
    x: 43,
    y: 24,
    width: 25,
  };
  assert.throws(() => parseStoryContent(unknownPose), /cafe\.regular\.art\.pose.*没有姿势/);

  const unknownExpression = draft();
  unknownExpression.cafe.regular.art = {
    character: 'cafe-regular',
    pose: 'bust',
    expression: 'angry',
    x: 43,
    y: 24,
    width: 25,
  };
  assert.throws(
    () => parseStoryContent(unknownExpression),
    /cafe\.regular\.art\.expression.*没有表情/,
  );

  const missingPose = draft();
  const art = missingPose.cafe.regular.art;
  assert.ok(!('asset' in art));
  delete (art as Partial<typeof art>).pose;
  assert.throws(() => parseStoryContent(missingPose), /cafe\.regular\.art\.pose.*请填写文字/);

  const extraField = draft();
  const sprite = extraField.dialogues[0]?.lines[0]?.sprite;
  assert.ok(sprite && typeof sprite !== 'string');
  Object.assign(sprite, { mood: 'calm' });
  assert.throws(() => parseStoryContent(extraField), /台词 1\.sprite\.mood.*只接受/);

  const mixedLayer = draft();
  Object.assign(mixedLayer.cafe.regular.art, { asset: 'story-regular-quiet.png' });
  assert.throws(() => parseStoryContent(mixedLayer), /cafe\.regular\.art.*不能同时填写/);

  const badAvatarView = draft();
  Object.assign(badAvatarView.cafe.regular, {
    mapAvatar: { character: 'cafe-regular', view: 'portrait' },
  });
  assert.throws(() => parseStoryContent(badAvatarView), /mapAvatar\.view.*avatar/);

  const unknownAvatarCharacter = draft();
  unknownAvatarCharacter.cafe.regular.mapAvatar = { character: 'cafe-ghost', view: 'avatar' };
  assert.throws(
    () => parseStoryContent(unknownAvatarCharacter),
    /cafe\.regular\.mapAvatar\.character.*找不到代码角色/,
  );

  const avatarAsPortrait = draft();
  avatarAsPortrait.cafe.reunion.sprite = {
    character: 'cafe-regular',
    view: 'avatar',
  } as never;
  assert.throws(() => parseStoryContent(avatarAsPortrait), /cafe\.reunion\.sprite\.view.*只接受/);

  const portraitAsAvatar = draft();
  portraitAsAvatar.cafe.regular.mapAvatar = {
    character: 'cafe-regular',
    pose: 'seated',
    expression: 'quiet',
  } as never;
  assert.throws(
    () => parseStoryContent(portraitAsAvatar),
    /cafe\.regular\.mapAvatar\.pose.*只接受/,
  );
});

test('legacy PNG references keep parsing alongside code references during migration', () => {
  const content = draft();
  content.cafe.regular.art = {
    asset: 'story-regular-quiet.png',
    x: 43,
    y: 24,
    width: 25,
  };
  content.cafe.regular.mapAvatar = 'story-regular-looking.png';
  content.cafe.reunion.sprite = 'story-regular-smiling.png';
  const parsed = parseStoryContent(content);
  assert.deepEqual(parsed.cafe.regular.art, {
    asset: 'story-regular-quiet.png',
    x: 43,
    y: 24,
    width: 25,
  });
  assert.equal(parsed.cafe.regular.mapAvatar, 'story-regular-looking.png');
  assert.equal(parsed.cafe.reunion.sprite, 'story-regular-smiling.png');
});

test('reading dialogue portraits accept code portrait references and reject broken ones', () => {
  const content = draft();
  content.cafe.regular.dialoguePortrait = {
    character: 'cafe-regular',
    pose: 'bust',
    expression: 'quiet',
  };
  assert.deepEqual(parseStoryContent(content).cafe.regular.dialoguePortrait, {
    character: 'cafe-regular',
    pose: 'bust',
    expression: 'quiet',
  });
  const broken = draft();
  broken.cafe.regular.dialoguePortrait = {
    character: 'cafe-ghost',
    pose: 'seated',
    expression: 'quiet',
  };
  assert.throws(
    () => parseStoryContent(broken),
    /cafe\.regular\.dialoguePortrait\.character.*找不到代码角色/,
  );
});

test('story projections expose code visuals for room, reunion, reading and map bubbles', () => {
  let progress = EMPTY_STORY_PROGRESS;
  const store = {
    read: () => progress,
    update: async (change: (current: typeof progress) => typeof progress) => {
      progress = change(progress);
    },
  };
  const story = new Story(store, DEFAULT_STORY_CONTENT);
  const initial = story.room();
  assert.ok(initial.guests[0]);
  assert.deepEqual(storyLayerVisual(initial.guests[0].art), {
    character: 'cafe-regular',
    pose: 'bust',
    expression: 'quiet',
  });
  assert.deepEqual(story.readingCharacters()['cafe-regular'].avatar, {
    character: 'cafe-regular',
    view: 'avatar',
  });

  progress = { ...EMPTY_STORY_PROGRESS, completedConversations: ['cafe-rain'] };
  const reunion = story.room();
  const guest = reunion.guests[0];
  assert.ok(guest);
  assert.deepEqual(storyLayerVisual(guest.art), {
    character: 'cafe-regular',
    pose: 'bust',
    expression: 'smiling',
  });
  assert.equal(guest.art.x, 43);
  assert.equal(guest.art.y, 24);
  assert.equal(guest.art.width, 25);
  assert.equal(
    reunion.props[0] && 'asset' in reunion.props[0] ? reunion.props[0].asset : '',
    'story-second-cup.png',
  );

  const content = draft();
  content.partner.map.avatar = { character: 'cafe-regular', view: 'avatar' };
  const encounter = new Story(store, parseStoryContent(content))
    .map([{ pageId: 'a', regionId: 'north', title: 'A', incomingReferences: 0, childCount: 2 }])
    .find(({ visitor }) => visitor === 'trail-partner');
  assert.deepEqual(encounter?.avatar, { character: 'cafe-regular', view: 'avatar' });
});

test('period variants, interrupt and read acknowledgement validate as dialogue references', () => {
  const content = DEFAULT_STORY_CONTENT;
  assert.deepEqual(content.cafe.reunionByPeriod, {
    dawn: 'cafe-reunion-dawn',
    afternoon: 'cafe-reunion-afternoon',
    dusk: 'cafe-reunion-dusk',
  });
  assert.equal(content.cafe.interruptDialogue, 'cafe-interrupt');
  assert.equal(content.cafe.readAcknowledgement, 'cafe-read-ack');

  const unknownVariant = draft();
  unknownVariant.cafe.reunionByPeriod = { dawn: 'missing' };
  assert.throws(() => parseStoryContent(unknownVariant), /cafe\.reunionByPeriod\.dawn/);

  const unknownPeriod = draft();
  unknownPeriod.cafe.reunionByPeriod = { monday: 'cafe-reunion' } as never;
  assert.throws(() => parseStoryContent(unknownPeriod), /时段应为/);

  const unknownInterrupt = draft();
  unknownInterrupt.cafe.interruptDialogue = 'missing';
  assert.throws(() => parseStoryContent(unknownInterrupt), /cafe\.interruptDialogue/);

  const unknownAck = draft();
  unknownAck.cafe.readAcknowledgement = 'missing';
  assert.throws(() => parseStoryContent(unknownAck), /cafe\.readAcknowledgement/);
});

test('legacy single-object guild topics normalize to per-type lists', () => {
  const legacy = draft();
  const parsed = parseStoryContent({
    ...legacy,
    cafe: {
      ...legacy.cafe,
      guildTopics: {
        write: {
          guest: 'cafe-regular',
          label: '今天又写了一点',
          dialogue: 'guild-writing-by-the-window',
        },
      },
    },
  });
  assert.deepEqual(parsed.cafe.guildTopics?.write, [
    {
      guest: 'cafe-regular',
      label: '今天又写了一点',
      dialogue: 'guild-writing-by-the-window',
    },
  ]);
});

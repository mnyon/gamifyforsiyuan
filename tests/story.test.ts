import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { Story } from '../src/features/story/application/Story.js';
import { DEFAULT_STORY_CONTENT } from '../src/features/story/application/DefaultStoryContent.js';
import { parseStoryContent } from '../src/features/story/application/ParseStoryContent.js';
import { compileCharacterPortrait } from '../src/features/story/application/PixelCharacters.js';
import { LocalStoryStore } from '../src/features/story/adapters/LocalStoryStore.js';
import {
  isStoryAssetLayer,
  storyLayerVisual,
  type StoryPortraitVisual,
} from '../src/features/story/application/StoryContent.js';

test('seated cafe sprites stay portrait-sized instead of regressing into half-body art', () => {
  const dialogueSprites = DEFAULT_STORY_CONTENT.dialogues.flatMap(({ lines }) =>
    lines.flatMap(({ sprite }) => (sprite ? [sprite] : [])),
  );
  const seatedSprites: StoryPortraitVisual[] = [
    storyLayerVisual(DEFAULT_STORY_CONTENT.cafe.regular.art),
    DEFAULT_STORY_CONTENT.cafe.reunion.sprite,
    ...dialogueSprites,
  ];
  assert.ok(seatedSprites.length > 0);

  for (const sprite of seatedSprites) {
    if (typeof sprite === 'string') {
      const file = new URL(`../assets/${sprite}`, import.meta.url);
      assert.ok(existsSync(file), `${sprite} should exist`);
      const png = readFileSync(file);
      const width = png.readUInt32BE(16);
      const height = png.readUInt32BE(20);
      assert.ok(height > width * 1.05, `${sprite} should use a tall portrait canvas`);
      continue;
    }
    const compiled = compileCharacterPortrait(sprite.character, sprite.pose, sprite.expression);
    assert.ok(
      compiled.height > compiled.width * 1.05,
      `${sprite.character}/${sprite.pose}/${sprite.expression} should keep a portrait canvas`,
    );
  }
});

test('the cafe offers the authored note after a guild commission without changing story progress', () => {
  const store = new LocalStoryStore('workspace', memoryStorage());
  const initial = store.read();
  let guildCommissionCompleted = false;
  const facts = () => ({ guildCommissionCompleted, guildCompletedTypes: [] });
  const story = new Story(store, DEFAULT_STORY_CONTENT, facts);
  assert.equal(story.room().note, undefined);
  guildCommissionCompleted = true;
  assert.ok(story.room().note?.text);
  assert.deepEqual(store.read(), initial);

  const olderContent = structuredClone(DEFAULT_STORY_CONTENT);
  delete olderContent.cafe.guildNote;
  assert.equal(new Story(store, parseStoryContent(olderContent), facts).room().note, undefined);
  assert.throws(
    () =>
      parseStoryContent({
        ...olderContent,
        cafe: {
          ...olderContent.cafe,
          guildNote: { label: '读便笺', text: '你好', x: 98, y: 30, width: 5 },
        },
      }),
    /cafe.guildNote.*画面内/,
  );
});

test('guild topics require known completion types, guests and read-only dialogue branches', () => {
  const content = structuredClone(DEFAULT_STORY_CONTENT);
  assert.ok(content.cafe.guildTopics?.todo);
  const topic = content.cafe.guildTopics.todo[0];
  assert.ok(topic);
  assert.throws(
    () =>
      parseStoryContent({
        ...content,
        cafe: { ...content.cafe, guildTopics: { unknown: topic } },
      }),
    /cafe.guildTopics.unknown/,
  );
  assert.throws(
    () =>
      parseStoryContent({
        ...content,
        cafe: { ...content.cafe, guildTopics: { todo: { ...topic, guest: 'unknown' } } },
      }),
    /cafe.guildTopics.todo.guest/,
  );
  topic.dialogue = 'missing';
  assert.throws(() => parseStoryContent(content), /cafe.guildTopics.todo\[0\].dialogue.*missing/);
  topic.dialogue = 'cafe-greeting';
  assert.throws(
    () => parseStoryContent(content),
    /cafe.guildTopics.todo\[0\].dialogue.*cafe-rain.*只能使用/,
  );
});

test('leaving halfway preserves the greeting and completing the conversation changes the next visit', async () => {
  const storage = memoryStorage();
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  const greeting = story.talk('cafe-regular');
  assert.ok(greeting);
  assert.equal(greeting.id, 'cafe-greeting');
  const conversation = await story.choose(greeting.id, 'stay');
  assert.equal(conversation.id, 'cafe-rain');
  assert.equal(storage.writes, 0);
  assert.equal(story.talk('cafe-regular')?.id, greeting.id);
  assert.deepEqual(story.room().props, []);
  await story.choose(conversation.id, 'wait');
  await story.choose(conversation.id, 'wait');
  assert.equal(storage.writes, 1);
  const reopened = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  const reunion = reopened.talk('cafe-regular');
  assert.equal(reunion?.id, 'cafe-reunion');
  const secondCup = reopened.room().props[0];
  assert.ok(secondCup && isStoryAssetLayer(secondCup));
  assert.equal(secondCup.asset, 'story-second-cup.png');
  const regularArt = reopened.room().guests[0]?.art;
  assert.ok(regularArt);
  assert.deepEqual(storyLayerVisual(regularArt), {
    character: 'cafe-regular',
    pose: 'bust',
    expression: 'smiling',
  });
  const extraCup = await reopened.choose(reunion.id, 'choice-1');
  assert.equal(extraCup.id, 'cafe-the-extra-cup');
  assert.deepEqual(
    extraCup.lines.map(({ sprite }) => sprite),
    [
      { character: 'cafe-regular', pose: 'bust', expression: 'quiet' },
      { character: 'cafe-regular', pose: 'bust', expression: 'shy-blush' },
    ],
  );
  assert.equal(storage.writes, 1);
});

test('authored options select independent branches in the running story', async () => {
  const draft = structuredClone(DEFAULT_STORY_CONTENT);
  const greeting = draft.dialogues[0];
  greeting.choices.push({ id: 'hello', label: '打个招呼', kind: 'open-dialogue', target: 'hello' });
  draft.dialogues.push({ id: 'hello', lines: [{ id: 'hi', text: '晚上好。' }], choices: [] });
  const storage = memoryStorage();
  const story = new Story(new LocalStoryStore('workspace', storage), parseStoryContent(draft));
  assert.deepEqual(
    story.talk('cafe-regular')?.choices.map((choice) => choice.id),
    ['stay', 'hello'],
  );
  assert.equal((await story.choose(greeting.id, 'hello')).lines[0].text, '晚上好。');
  assert.equal((await story.choose(greeting.id, 'stay')).id, 'cafe-rain');
  await assert.rejects(story.choose(greeting.id, 'missing'));
  assert.equal(storage.writes, 0);
});

test('the story parser identifies invalid branches, duplicate IDs, missing images and invalid layers', () => {
  const draft = structuredClone(DEFAULT_STORY_CONTENT);
  draft.dialogues[0].choices[0].target = 'missing';
  assert.throws(() => parseStoryContent(draft), /cafe-greeting.*stay.*missing/);
  draft.dialogues[0].choices[0].target = 'cafe-rain';
  draft.dialogues[0].choices.push(draft.dialogues[0].choices[0]);
  assert.throws(() => parseStoryContent(draft), /cafe-greeting.*编号重复.*stay/);
  draft.dialogues[0].choices.pop();
  assert.throws(() => parseStoryContent(draft, new Set()), /找不到素材/);
  draft.cafe.regular.art.x = 99;
  assert.throws(() => parseStoryContent(draft), /cafe.regular.art.*画面内/);
});

test('an unknown cafe story record version stays intact when updating progress', async () => {
  const storage = memoryStorage();
  const key = 'workspace:cafe-story';
  const raw = '{"version":2}';
  storage.setItem(key, raw);
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  await assert.rejects(story.choose('cafe-rain', 'wait'), /故事记录格式/);
  assert.equal(storage.getItem(key), raw);
});

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    writes: 0,
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      this.writes++;
      values.set(key, value);
    },
  };
}

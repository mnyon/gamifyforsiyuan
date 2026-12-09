import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { Story } from '../src/features/story/application/Story.js';
import { DEFAULT_STORY_CONTENT } from '../src/features/story/application/DefaultStoryContent.js';
import { parseStoryContent } from '../src/features/story/application/ParseStoryContent.js';
import { LocalStoryStore } from '../src/features/story/adapters/LocalStoryStore.js';

const locations = [
  { pageId: 'c', regionId: 'north', title: 'Third page', incomingReferences: 4, childCount: 0 },
  { pageId: 'a', regionId: 'north', title: 'First page', incomingReferences: 1, childCount: 0 },
  { pageId: 'b', regionId: 'south', title: 'Second page', incomingReferences: 4, childCount: 0 },
  { pageId: 'd', regionId: 'south', title: 'Fourth page', incomingReferences: 3, childCount: 0 },
];

test('the sheep appears at the strongest visible crossroads, with ties resolved by ID', () => {
  const story = new Story(new LocalStoryStore('workspace', memoryStorage()), DEFAULT_STORY_CONTENT);
  assert.equal(
    story.map(locations).find(({ visitor }) => visitor === 'map-visitor')?.anchor.pageId,
    'b',
  );
  assert.equal(
    story.map(locations.slice().reverse()).find(({ visitor }) => visitor === 'map-visitor')?.anchor
      .pageId,
    'b',
  );
  assert.match(
    story.map(locations).find(({ visitor }) => visitor === 'map-visitor')?.introduction ?? '',
    /引用.*「Second page」/,
  );
  assert.equal(
    story
      .map(locations.filter((page) => page.pageId !== 'b'))
      .find(({ visitor }) => visitor === 'map-visitor')?.anchor.pageId,
    'c',
  );
  assert.equal(
    story
      .map(locations.filter((page) => page.incomingReferences < 2))
      .find(({ visitor }) => visitor === 'map-visitor'),
    undefined,
  );
});

test('choosing a nearby page brings the sheep inside and preserves the anchor', async () => {
  const storage = memoryStorage();
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  assert.deepEqual(
    story.room().guests.map((guest) => guest.id),
    ['cafe-regular'],
  );
  assert.equal(story.talk('map-visitor'), undefined);
  const encounter = story.map(locations).find(({ visitor }) => visitor === 'map-visitor');
  assert.ok(encounter);
  assert.equal(encounter.anchor.pageId, 'b');
  assert.deepEqual(
    encounter.pages.map((page) => page.pageId),
    ['b', 'd'],
  );
  await assert.rejects(story.select(encounter, 'a'));
  assert.deepEqual(
    story.room().guests.map((guest) => guest.id),
    ['cafe-regular'],
  );
  await story.select(encounter, 'd');
  assert.deepEqual(
    story.room().guests.map((guest) => guest.id),
    ['cafe-regular', 'map-visitor'],
  );

  const reopened = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  assert.equal(
    reopened.map(locations.slice().reverse()).find(({ visitor }) => visitor === 'map-visitor')
      ?.anchor.pageId,
    'b',
  );
  assert.equal(
    reopened
      .map(locations.filter((page) => page.pageId !== 'b'))
      .find(({ visitor }) => visitor === 'map-visitor'),
    undefined,
  );
  const changed = locations.map((page) =>
    page.pageId === 'b' ? { ...page, incomingReferences: 0, childCount: 0 } : page,
  );
  assert.equal(
    reopened.map(changed).find(({ visitor }) => visitor === 'map-visitor')?.anchor.pageId,
    'b',
  );
  assert.equal(
    reopened.map(locations).find(({ visitor }) => visitor === 'map-visitor')?.selected,
    true,
  );
  assert.equal(
    new Story(new LocalStoryStore('other', storage), DEFAULT_STORY_CONTENT).talk('map-visitor'),
    undefined,
  );
});

test('reopening dialogue preserves the prompt until an explicit, idempotent report', async () => {
  const storage = memoryStorage();
  const store = new LocalStoryStore('workspace', storage);
  const story = new Story(store, DEFAULT_STORY_CONTENT);
  await assert.rejects(story.choose('map-visitor', 'visitor-asks-about-starting-page', 'report'));
  const encounter = story.map(locations).find(({ visitor }) => visitor === 'map-visitor');
  assert.ok(encounter);
  await story.select(encounter, 'b');
  await story.select(encounter, 'b');
  await assert.rejects(story.select(encounter, 'd'));
  assert.equal(storage.writes, 1);
  assert.equal(story.talk('map-visitor')?.choices[0]?.kind, 'report-tidying');
  assert.equal(story.talk('map-visitor')?.lines.length, 2);
  assert.equal(storage.writes, 1);
  await story.choose('map-visitor', 'visitor-asks-about-starting-page', 'report');
  await story.choose('map-visitor', 'visitor-asks-about-starting-page', 'report');
  assert.equal(storage.writes, 2);
  const reopened = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  assert.equal(reopened.talk('map-visitor')?.id, 'visitor-remembers-report');
  assert.deepEqual(reopened.talk('map-visitor')?.choices, []);
  assert.equal(reopened.talk('cafe-regular')?.id, 'cafe-greeting');
});

test('leaving halfway preserves the greeting and completing the conversation changes the next visit', async () => {
  const storage = memoryStorage();
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  const greeting = story.talk('cafe-regular');
  assert.ok(greeting);
  assert.equal(greeting.id, 'cafe-greeting');
  const conversation = await story.choose('cafe-regular', greeting.id, 'stay');
  assert.equal(conversation.id, 'cafe-rain');
  assert.equal(storage.writes, 0);
  assert.equal(story.talk('cafe-regular')?.id, greeting.id);
  assert.deepEqual(story.room().props, []);
  await story.choose('cafe-regular', conversation.id, 'wait');
  await story.choose('cafe-regular', conversation.id, 'wait');
  assert.equal(storage.writes, 1);
  const reopened = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  assert.equal(reopened.talk('cafe-regular')?.id, 'cafe-reunion');
  assert.equal(reopened.room().props[0]?.asset, 'story-second-cup.png');
  assert.equal(reopened.room().guests[0]?.art?.asset, 'story-regular-smiling.png');
  assert.equal(
    reopened.map(locations).find(({ visitor }) => visitor === 'map-visitor')?.selected,
    false,
  );
  const encounter = reopened.map(locations).find(({ visitor }) => visitor === 'map-visitor');
  assert.ok(encounter);
  await reopened.select(encounter, 'b');
  assert.equal(reopened.talk('map-visitor')?.id, 'visitor-asks-about-starting-page');
  assert.equal(reopened.talk('cafe-regular')?.id, 'cafe-reunion');
});

test('a version one map encounter survives an independent cafe conversation', async () => {
  const storage = memoryStorage();
  storage.setItem(
    'workspace:story',
    '{"version":1,"anchorPageId":"a","pageId":"c","reported":true}',
  );
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  const greeting = story.talk('cafe-regular');
  assert.ok(greeting);
  const conversation = await story.choose('cafe-regular', greeting.id, 'stay');
  await story.choose('cafe-regular', conversation.id, 'wait');
  const restored = new LocalStoryStore('workspace', storage).read();
  assert.deepEqual(restored.encounters['map-visitor'], {
    anchorPageId: 'a',
    pageId: 'c',
    reported: true,
  });
  assert.deepEqual(restored.completedConversations, [conversation.id]);
  assert.equal(
    story.map(locations).find(({ visitor }) => visitor === 'map-visitor')?.anchor.pageId,
    'a',
  );
  assert.equal(story.talk('map-visitor')?.id, 'visitor-remembers-report');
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
  assert.equal(
    (await story.choose('cafe-regular', greeting.id, 'hello')).lines[0].text,
    '晚上好。',
  );
  assert.equal((await story.choose('cafe-regular', greeting.id, 'stay')).id, 'cafe-rain');
  await assert.rejects(story.choose('cafe-regular', greeting.id, 'missing'));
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

test('a branch with a map report cannot be reached from either cafe regular greeting', () => {
  const draft = structuredClone(DEFAULT_STORY_CONTENT);
  const regularGreetings = [draft.cafe.firstDialogue, draft.cafe.reunion.dialogue];
  const mapDialogue = draft.sheep.dialogues.invited;
  for (const greeting of regularGreetings) {
    const entry = draft.dialogues.find(({ id }) => id === greeting);
    assert.ok(entry);
    entry.choices.push({
      id: 'loop',
      label: '再坐一会儿',
      kind: 'open-dialogue',
      target: greeting,
    });
    assert.doesNotThrow(() => parseStoryContent(draft));
    entry.choices.push({
      id: 'map-branch',
      label: '聊聊地图',
      kind: 'open-dialogue',
      target: mapDialogue,
    });
    assert.throws(
      () => parseStoryContent(draft),
      /visitor-asks-about-starting-page.*report.*窗边常客/,
    );
    entry.choices.pop();
  }
});

test('an unknown record version stays intact when the story tries to update it', async () => {
  const storage = memoryStorage();
  storage.setItem('workspace:story', '{"version":4}');
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  assert.throws(() => story.room());
  await assert.rejects(story.choose('map-visitor', 'visitor-asks-about-starting-page', 'report'));
  assert.equal(storage.getItem('workspace:story'), '{"version":4}');
});

test('the partner follows note hierarchy and keeps progress independent of a v2 sheep encounter', async () => {
  const storage = memoryStorage();
  const startingPage = { anchorPageId: 'b', pageId: 'd', reported: false };
  storage.setItem(
    'workspace:story',
    JSON.stringify({
      version: 2,
      encounter: startingPage,
      completedConversations: ['cafe-rain'],
    }),
  );
  const combined = locations.map((location) => ({
    ...location,
    childCount: location.pageId === 'b' || location.pageId === 'c' ? 2 : 1,
  }));
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  const [sheep, partner] = story.map(combined.slice().reverse());
  assert.equal(sheep.visitor, 'map-visitor');
  assert.equal(partner.visitor, 'trail-partner');
  assert.equal(partner.anchor.pageId, 'b');
  assert.equal(sheep.anchor.pageId, partner.anchor.pageId);
  assert.equal(sheep.selected, true);
  assert.equal(partner.selected, false);
  assert.match(partner.introduction, /「Second page」.*岔开/);
  assert.equal(story.talk('trail-partner'), undefined);
  await assert.rejects(story.choose('trail-partner', 'partner-asks-about-the-trail', 'report'));
  await story.select(partner, 'b');
  await story.select(partner, 'b');
  await story.choose('trail-partner', 'partner-asks-about-the-trail', 'rest');
  assert.equal(story.talk('trail-partner')?.id, 'partner-asks-about-the-trail');
  await story.choose('trail-partner', 'partner-asks-about-the-trail', 'report');
  await story.choose('trail-partner', 'partner-asks-about-the-trail', 'report');
  assert.equal(storage.writes, 3);

  const store = new LocalStoryStore('workspace', storage);
  const reopened = new Story(store, DEFAULT_STORY_CONTENT);
  assert.deepEqual(store.read().encounters, {
    'map-visitor': startingPage,
    'trail-partner': { anchorPageId: 'b', pageId: 'b', reported: true },
  });
  assert.deepEqual(
    reopened.room().guests.map(({ id }) => id),
    ['cafe-regular', 'map-visitor', 'trail-partner'],
  );
  assert.equal(reopened.talk('cafe-regular')?.id, 'cafe-reunion');
  assert.equal(reopened.talk('map-visitor')?.id, 'visitor-asks-about-starting-page');
  assert.equal(reopened.talk('trail-partner')?.id, 'partner-remembers-the-trail');
  assert.deepEqual(reopened.map(combined.filter(({ pageId }) => pageId !== 'b')), []);
  assert.equal(reopened.map(locations)[1]?.anchor.pageId, 'b');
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

import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { Story } from '../src/features/story/application/Story.js';
import { DEFAULT_STORY_CONTENT } from '../src/features/story/application/DefaultStoryContent.js';
import { parseStoryContent } from '../src/features/story/application/ParseStoryContent.js';
import { LocalStoryStore } from '../src/features/story/adapters/LocalStoryStore.js';
import type { StoryGuildCompletion } from '../src/features/story/application/StoryContent.js';
import type { StoryTaskPort, StoryTaskProgress } from '../src/features/story/application/Story.js';

const locations = [
  { pageId: 'c', regionId: 'north', title: 'Third page', incomingReferences: 4, childCount: 0 },
  { pageId: 'a', regionId: 'north', title: 'First page', incomingReferences: 1, childCount: 0 },
  { pageId: 'b', regionId: 'south', title: 'Second page', incomingReferences: 4, childCount: 0 },
  { pageId: 'd', regionId: 'south', title: 'Fourth page', incomingReferences: 3, childCount: 0 },
];

test('seated cafe sprites stay portrait-sized instead of regressing into half-body art', () => {
  const dialogueSprites = DEFAULT_STORY_CONTENT.dialogues.flatMap(({ lines }) =>
    lines.flatMap(({ sprite }) => (sprite ? [sprite] : [])),
  );
  const seatedSprites = new Set([
    DEFAULT_STORY_CONTENT.cafe.regular.art.asset,
    DEFAULT_STORY_CONTENT.cafe.reunion.sprite,
    DEFAULT_STORY_CONTENT.sheep.guest.art.asset,
    DEFAULT_STORY_CONTENT.partner.guest.art.asset,
    ...dialogueSprites,
  ]);
  assert.ok(seatedSprites.size > 0);

  for (const asset of seatedSprites) {
    const file = new URL(`../assets/${asset}`, import.meta.url);
    assert.ok(existsSync(file), `${asset} should exist`);
    const png = readFileSync(file);
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    assert.ok(
      height > width * 1.1,
      `${asset} should use a portrait canvas that leaves room for seated legs`,
    );
  }
});

test('the cafe offers the authored note after a guild commission without changing story progress', () => {
  const store = new LocalStoryStore('workspace', memoryStorage());
  const initial = store.read();
  let guildCommissionCompleted = false;
  const facts = () => ({ guildCommissionCompleted, guildCompletedTypes: [] });
  const story = new Story(store, DEFAULT_STORY_CONTENT, facts);
  assert.equal(story.room().guildNote, undefined);
  guildCommissionCompleted = true;
  assert.ok(story.room().guildNote?.text);
  assert.deepEqual(store.read(), initial);

  const olderContent = structuredClone(DEFAULT_STORY_CONTENT);
  delete olderContent.cafe.guildNote;
  assert.equal(
    new Story(store, parseStoryContent(olderContent), facts).room().guildNote,
    undefined,
  );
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

test('guild topics match saved marks and keep the current map agreement intact', async () => {
  const storage = memoryStorage();
  const store = new LocalStoryStore('workspace', storage);
  let guildCompletedTypes: StoryGuildCompletion[] = [];
  const facts = () => ({
    guildCommissionCompleted: guildCompletedTypes.length > 0,
    guildCompletedTypes,
  });
  const story = new Story(store, DEFAULT_STORY_CONTENT, facts);
  const partner = story.map(locations).find(({ visitor }) => visitor === 'trail-partner');
  assert.ok(partner);
  await story.select(partner, partner.anchor.pageId);
  const pending = story.talk('trail-partner');
  assert.ok(pending?.agreement);
  assert.deepEqual(pending.guildTopics, []);

  guildCompletedTypes = ['write', 'todo', 'tidy'];
  const reopened = new Story(
    new LocalStoryStore('workspace', storage),
    DEFAULT_STORY_CONTENT,
    facts,
  );
  const withTopic = reopened.talk('trail-partner');
  assert.deepEqual(withTopic?.agreement, pending.agreement);
  assert.deepEqual(withTopic?.choices, pending.choices);
  assert.equal(withTopic?.guildTopics?.[0].dialogue.id, 'guild-todo-by-the-stove');
  assert.deepEqual(
    reopened.talk('cafe-regular')?.guildTopics?.map(({ dialogue }) => dialogue.id),
    ['guild-writing-by-the-window'],
  );
  assert.deepEqual(
    reopened.talk('map-visitor')?.guildTopics?.map(({ dialogue }) => dialogue.id),
    ['guild-tidying-at-the-table'],
  );
  assert.equal(storage.writes, 1);

  const olderContent = structuredClone(DEFAULT_STORY_CONTENT);
  delete olderContent.cafe.guildTopics;
  assert.deepEqual(
    new Story(store, parseStoryContent(olderContent), facts).talk('trail-partner')?.guildTopics,
    [],
  );
});

test('guild topics require known completion types, guests and read-only dialogue branches', () => {
  const content = structuredClone(DEFAULT_STORY_CONTENT);
  assert.ok(content.cafe.guildTopics?.todo);
  const topic = content.cafe.guildTopics.todo;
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
  assert.throws(() => parseStoryContent(content), /cafe.guildTopics.todo.dialogue.*missing/);
  topic.dialogue = 'cafe-greeting';
  assert.throws(
    () => parseStoryContent(content),
    /cafe.guildTopics.todo.dialogue.*cafe-rain.*只能使用/,
  );
});

test('map tasks start on page selection and gate the story report until complete', async () => {
  const storage = memoryStorage();
  const store = new LocalStoryStore('workspace', storage);
  const statuses = new Map<string, StoryTaskProgress>();
  const starts: Array<{ key: string; pageId: string; kind: string; count: number }> = [];
  const tasks: StoryTaskPort = {
    async start({ key, pageId, task }) {
      starts.push({ key, pageId, kind: task.kind, count: task.count });
      statuses.set(key, { current: 0, target: task.count, completed: false });
    },
    async cancel(key) {
      statuses.delete(key);
    },
    async refresh(key) {
      return statuses.get(key);
    },
    status(key) {
      return statuses.get(key);
    },
  };
  const story = new Story(store, DEFAULT_STORY_CONTENT, undefined, tasks);
  const partner = story.map(locations).find(({ visitor }) => visitor === 'trail-partner');
  assert.ok(partner);
  assert.deepEqual(partner.task, {
    label: '删除内容块',
    current: 0,
    target: 1,
    completed: false,
  });
  await story.select(partner, partner.anchor.pageId);
  assert.deepEqual(starts, [
    {
      key: 'story:trail-partner:first',
      pageId: partner.anchor.pageId,
      kind: 'remove-blocks',
      count: 1,
    },
  ]);
  const pending = story.talk('trail-partner');
  assert.equal(pending?.agreement?.task?.completed, false);
  await assert.rejects(
    story.choose('trail-partner', 'partner-asks-about-the-trail', 'report'),
    /还没有完成/,
  );
  statuses.set('story:trail-partner:first', {
    current: 1,
    target: 1,
    completed: true,
  });
  const completed = story.talk('trail-partner');
  assert.equal(completed?.agreement?.task?.completed, true);
  await story.choose('trail-partner', 'partner-asks-about-the-trail', 'report');
  assert.equal(story.talk('trail-partner')?.id, 'partner-welcomes-back');
});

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

test('the partner can greet players before a map encounter without writing progress', () => {
  const storage = memoryStorage();
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  const guest = story.room().guests.find(({ id }) => id === 'trail-partner');
  assert.equal(guest?.name, '旅伴');
  assert.equal(story.talk('trail-partner')?.id, 'partner-by-the-stove');
  assert.deepEqual(story.talk('trail-partner')?.choices, []);
  const map = locations.map((location) => ({ ...location, childCount: 2 }));
  const encounter = story.map(map).find(({ visitor }) => visitor === 'trail-partner');
  assert.equal(encounter?.name, guest?.name);
  assert.equal(encounter?.startingPage, undefined);
  assert.equal(storage.writes, 0);
});

test('the first partner encounter uses any visible page, preferring pages with children', async () => {
  const storage = memoryStorage();
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  const onlyPage = { ...locations[1], incomingReferences: 0 };
  const parent = { ...locations[0], childCount: 1 };
  assert.deepEqual(story.map([]), []);
  assert.equal(
    story.map([onlyPage, parent]).find(({ visitor }) => visitor === 'trail-partner')?.anchor,
    parent,
  );
  assert.equal(
    story.map([locations[0], onlyPage]).find(({ visitor }) => visitor === 'trail-partner')?.anchor,
    onlyPage,
  );

  const [encounter, ...others] = story.map([onlyPage]);
  assert.equal(others.length, 0);
  assert.ok(encounter);
  assert.equal(encounter.visitor, 'trail-partner');
  assert.deepEqual(encounter.pages, [onlyPage]);
  await story.select(encounter, onlyPage.pageId);

  const reopened = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  assert.equal(
    reopened
      .map([onlyPage, { ...parent, childCount: 4 }])
      .find(({ visitor }) => visitor === 'trail-partner')?.anchor,
    onlyPage,
  );
  assert.equal(
    reopened.map([parent]).find(({ visitor }) => visitor === 'trail-partner'),
    undefined,
  );
});

test('the sheep greets players indoors before choosing a page and remembers the map anchor', async () => {
  const storage = memoryStorage();
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  assert.deepEqual(
    story.room().guests.map((guest) => guest.id),
    ['cafe-regular', 'map-visitor', 'trail-partner'],
  );
  assert.equal(story.talk('map-visitor')?.id, 'visitor-by-the-table');
  assert.equal(storage.writes, 0);
  const encounter = story.map(locations).find(({ visitor }) => visitor === 'map-visitor');
  assert.ok(encounter);
  assert.equal(encounter.anchor.pageId, 'b');
  assert.equal(encounter.name, '羊女士');
  assert.equal(encounter.agreement, DEFAULT_STORY_CONTENT.sheep.map.agreement);
  assert.deepEqual(
    encounter.pages.map((page) => page.pageId),
    ['b', 'd'],
  );
  await assert.rejects(story.select(encounter, 'a'));
  assert.equal(story.talk('map-visitor')?.id, 'visitor-by-the-table');
  await story.select(encounter, 'd');
  assert.equal(story.talk('map-visitor')?.id, 'visitor-asks-about-starting-page');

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
  assert.deepEqual(
    reopened.map(locations).find(({ visitor }) => visitor === 'map-visitor')?.startingPage,
    { pageId: 'd', title: 'Fourth page' },
  );
  assert.equal(
    new Story(new LocalStoryStore('other', storage), DEFAULT_STORY_CONTENT).talk('map-visitor')?.id,
    'visitor-by-the-table',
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
  const reunion = reopened.talk('cafe-regular');
  assert.equal(reunion?.id, 'cafe-reunion');
  assert.equal(reopened.room().props[0]?.asset, 'story-second-cup.png');
  assert.equal(reopened.room().guests[0]?.art?.asset, 'story-regular-smiling.png');
  const extraCup = await reopened.choose('cafe-regular', reunion.id, 'choice-1');
  assert.equal(extraCup.id, 'cafe-the-extra-cup');
  assert.deepEqual(
    extraCup.lines.map(({ sprite }) => sprite),
    ['story-regular-quiet.png', 'story-regular-smiling.png'],
  );
  assert.equal(storage.writes, 1);
  assert.equal(
    reopened.map(locations).find(({ visitor }) => visitor === 'map-visitor')?.startingPage,
    undefined,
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
  const withTask = structuredClone(DEFAULT_STORY_CONTENT);
  withTask.partner.map.task = { kind: 'remove-blocks', count: 0 };
  assert.throws(() => parseStoryContent(withTask), /partner.map.task.count.*正整数/);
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

test('a greeting before choosing a starting page cannot lead to a map report', () => {
  const draft = structuredClone(DEFAULT_STORY_CONTENT);
  draft.partner.dialogues.beforeStartingPage = draft.partner.dialogues.invited;
  assert.throws(() => parseStoryContent(draft), /partner-asks-about-the-trail.*选定起点前/);
});

test('an unknown record version stays intact when the story tries to update it', async () => {
  const storage = memoryStorage();
  storage.setItem('workspace:story', '{"version":5}');
  const story = new Story(new LocalStoryStore('workspace', storage), DEFAULT_STORY_CONTENT);
  assert.throws(() => story.room());
  await assert.rejects(story.choose('map-visitor', 'visitor-asks-about-starting-page', 'report'));
  assert.equal(storage.getItem('workspace:story'), '{"version":5}');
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
  assert.equal(sheep.startingPage?.pageId, startingPage.pageId);
  assert.equal(partner.startingPage, undefined);
  assert.equal(partner.agreement, DEFAULT_STORY_CONTENT.partner.map.agreement);
  assert.match(partner.introduction, /「Second page」/);
  assert.equal(story.talk('trail-partner')?.id, 'partner-by-the-stove');
  await assert.rejects(story.choose('trail-partner', 'partner-asks-about-the-trail', 'report'));
  await story.select(partner, 'd');
  await story.select(partner, 'd');
  await story.choose('trail-partner', 'partner-asks-about-the-trail', 'rest');
  assert.equal(story.talk('trail-partner')?.id, 'partner-asks-about-the-trail');
  await story.choose('trail-partner', 'partner-asks-about-the-trail', 'report');
  await story.choose('trail-partner', 'partner-asks-about-the-trail', 'report');
  assert.equal(storage.writes, 3);

  const store = new LocalStoryStore('workspace', storage);
  const reopened = new Story(store, DEFAULT_STORY_CONTENT);
  assert.deepEqual(store.read().encounters, {
    'map-visitor': startingPage,
    'trail-partner': { anchorPageId: 'b', pageId: 'd', reported: true },
  });
  assert.deepEqual(
    reopened.room().guests.map(({ id }) => id),
    ['cafe-regular', 'map-visitor', 'trail-partner'],
  );
  assert.equal(reopened.talk('cafe-regular')?.id, 'cafe-reunion');
  assert.equal(reopened.talk('map-visitor')?.id, 'visitor-asks-about-starting-page');
  assert.equal(reopened.talk('trail-partner')?.id, 'partner-welcomes-back');
});

test('a completed v3 agreement makes the next map invitation available without rewriting the save', async () => {
  const storage = memoryStorage();
  const first = { anchorPageId: 'b', pageId: 'd', reported: true };
  storage.setItem(
    'workspace:story',
    JSON.stringify({
      version: 3,
      encounters: { 'trail-partner': first },
      completedConversations: ['cafe-rain'],
    }),
  );
  const store = new LocalStoryStore('workspace', storage);
  const story = new Story(store, DEFAULT_STORY_CONTENT);
  const partnerEncounter = (story: Story, visible = locations) => {
    const encounter = story.map(visible).find(({ visitor }) => visitor === 'trail-partner');
    assert.ok(encounter);
    return encounter;
  };
  const offer = partnerEncounter(story);
  const followUpId = 'an-open-question';
  assert.equal(offer.followUpId, followUpId);
  assert.equal(offer.startingPage, undefined);
  assert.equal(offer.anchor.pageId, 'a');
  assert.equal(partnerEncounter(story, locations.slice().reverse()).anchor.pageId, 'a');
  assert.equal(
    partnerEncounter(
      story,
      locations.filter(({ pageId }) => pageId === 'd'),
    ).anchor.pageId,
    'd',
  );
  const greeting = story.talk('trail-partner');
  assert.equal(greeting?.id, 'partner-welcomes-back');
  assert.equal(greeting.followUpId, followUpId);
  const resting = await story.choose('trail-partner', greeting.id, 'rest', greeting.followUpId);
  assert.equal(resting.id, 'partner-stays-by-the-stove');
  assert.deepEqual(resting.choices, []);
  const invitation = await story.choose(
    'trail-partner',
    greeting.id,
    'another-walk',
    greeting.followUpId,
  );
  assert.equal(invitation.id, 'partner-points-to-the-map');
  assert.match(invitation.lines[0].text, /旅人地图册.*「新约定」/);
  assert.deepEqual(partnerEncounter(story), offer);
  assert.equal(storage.writes, 1);
  await assert.rejects(
    story.choose('trail-partner', 'partner-asks-about-the-question', 'report', followUpId),
  );
  await assert.rejects(story.select(offer, 'd'));
  await story.select(offer, 'c');
  await story.select(offer, 'c');

  const reopened = new Story(store, DEFAULT_STORY_CONTENT);
  const pending = partnerEncounter(reopened);
  assert.equal(pending.anchor.pageId, 'a');
  assert.deepEqual(pending.startingPage, { pageId: 'c', title: 'Third page' });
  const withoutPage = locations.filter(({ pageId }) => pageId !== 'c');
  assert.equal(partnerEncounter(reopened, withoutPage).startingPage?.pageId, 'c');
  assert.equal(partnerEncounter(reopened, withoutPage).startingPage?.title, undefined);
  const dialogue = reopened.talk('trail-partner');
  assert.equal(dialogue?.id, 'partner-asks-about-the-question');
  assert.equal(dialogue.followUpId, followUpId);
  await reopened.choose('trail-partner', dialogue.id, 'rest', dialogue.followUpId);
  await reopened.choose('trail-partner', 'partner-asks-about-the-trail', 'report');
  await assert.rejects(reopened.choose('trail-partner', dialogue.id, 'report'));
  assert.equal(storage.writes, 2);
  assert.equal(reopened.talk('trail-partner')?.id, dialogue.id);
  await reopened.choose('trail-partner', dialogue.id, 'report', dialogue.followUpId);
  await reopened.choose('trail-partner', dialogue.id, 'report', dialogue.followUpId);
  assert.equal(storage.writes, 3);
  assert.equal(JSON.parse(storage.getItem('workspace:story') ?? '{}').version, 4);
  assert.deepEqual(store.read().encounters['trail-partner'], {
    ...first,
    followUps: { [followUpId]: { anchorPageId: 'a', pageId: 'c', reported: true } },
  });
  const finished = new Story(store, DEFAULT_STORY_CONTENT);
  assert.ok(partnerEncounter(finished).completed);
  assert.equal(finished.talk('trail-partner')?.id, 'partner-remembers-the-question');
  assert.equal(finished.talk('cafe-regular')?.id, 'cafe-reunion');
});

test('authored follow-ups must have a reachable report and an independent ID', () => {
  const draft = structuredClone(DEFAULT_STORY_CONTENT);
  const followUps = draft.partner.followUps;
  assert.ok(followUps);
  const [followUp] = followUps;
  followUps.push(structuredClone(followUp));
  assert.throws(() => parseStoryContent(draft), /followUps.*编号重复/);
  followUps.pop();
  const firstInvited = draft.partner.dialogues.invited;
  draft.partner.dialogues.invited = draft.partner.dialogues.reported;
  assert.throws(() => parseStoryContent(draft), /partner.dialogues.invited.*需要能走到/);
  draft.partner.dialogues.invited = firstInvited;
  followUp.dialogues.available = followUp.dialogues.invited;
  assert.throws(() => parseStoryContent(draft), /等候再次选页.*不能使用/);
  followUp.dialogues.available = followUp.dialogues.reported;
  followUp.dialogues.invited = followUp.dialogues.reported;
  assert.throws(() => parseStoryContent(draft), /dialogues.invited.*需要能走到/);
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

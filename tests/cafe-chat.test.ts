import assert from 'node:assert/strict';
import test from 'node:test';
import { CafeChat, type CafeChatDeps } from '../src/features/story/application/CafeChat.js';
import type { CafeJournalStore, CafeVisit } from '../src/features/story/application/CafeJournal.js';
import {
  defaultCafePreferences,
  type CafeMemoryStore,
  type CafePageReader,
  type CafePreferences,
  type CafePreferencesStore,
  type CafeReactionLogStore,
  type CafeReactionTrace,
} from '../src/features/story/application/CafeChatPorts.js';
import type { CafeMemoryEntry } from '../src/features/story/domain/CafeMemory.js';

function stores(initial: Partial<CafePreferences> = {}) {
  let visits: readonly CafeVisit[] = [];
  let memories: readonly CafeMemoryEntry[] = [];
  let traces: readonly CafeReactionTrace[] = [];
  let preferences: CafePreferences = { ...defaultCafePreferences, ...initial };
  let next = 0;
  let now = new Date(2026, 11, 13, 14, 0, 0).getTime();
  const journal: CafeJournalStore = {
    read: () => visits,
    update: async (change) => {
      visits = change(visits);
    },
  };
  const memory: CafeMemoryStore = {
    read: () => memories,
    update: async (change) => {
      memories = change(memories);
    },
  };
  const traceLog: CafeReactionLogStore = {
    read: () => traces,
    append: async (trace) => {
      traces = [...traces, trace];
    },
    remove: async (entryIds) => {
      traces = traces.filter((trace) => !entryIds.has(trace.entryId));
    },
  };
  const preferenceStore: CafePreferencesStore = {
    read: () => preferences,
    update: async (change) => {
      preferences = change(preferences);
    },
  };
  return {
    journal,
    memory,
    traceLog,
    preferenceStore,
    newId: () => 'id-' + ++next,
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
    get visits() {
      return visits;
    },
    get memories() {
      return memories;
    },
    get traces() {
      return traces;
    },
    get preferences() {
      return preferences;
    },
  };
}

function openChat(state: ReturnType<typeof stores>, extra: Partial<CafeChatDeps> = {}): CafeChat {
  return new CafeChat(
    {
      journal: state.journal,
      memory: state.memory,
      traces: state.traceLog,
      preferences: state.preferenceStore,
      newId: state.newId,
      now: state.now,
      ...extra,
    },
    state.newId(),
  );
}

test('a first visit opens with a moment and a reply records words, reaction, memory and trace', async () => {
  const state = stores();
  const chat = openChat(state);
  await chat.start();
  assert.deepEqual(
    chat.currentEntries.map(({ kind, text }) => [kind, text]),
    [
      ['reaction', '☕'],
      ['action', '她抬头看见了你，把杯子往旁边挪了挪。'],
    ],
  );
  const result = await chat.say('今天下雨了，有点累。');
  assert.equal(result.reaction?.emoji, '🌧️');
  assert.equal(result.reaction?.expression, 'quiet');
  assert.deepEqual(
    chat.currentEntries.slice(-2).map(({ kind }) => kind),
    ['player', 'reaction'],
  );
  assert.equal(state.traces.length, 1);
  assert.equal(state.traces[0]?.text, '今天下雨了，有点累。');
  assert.equal(state.traces[0]?.emoji, '🌧️');
  assert.ok(
    state.memories.some(
      ({ kind, text }) => kind === 'player-word' && text === '今天下雨了，有点累。',
    ),
  );
  assert.ok(state.memories.some(({ kind }) => kind === 'reaction'));
});

test('turning replies off records only the player words and no trace', async () => {
  const state = stores({ replyEnabled: false });
  const chat = openChat(state);
  await chat.start();
  const before = chat.currentEntries.length;
  const result = await chat.say('今天下雨了。');
  assert.equal(result.reaction, undefined);
  assert.equal(chat.currentEntries.length, before + 1);
  assert.equal(chat.currentEntries.at(-1)?.kind, 'player');
  assert.equal(state.traces.length, 0);
});

test('a later visit recalls remembered words, or notices a recently opened page', async () => {
  const state = stores();
  const first = openChat(state);
  await first.start();
  await first.say('今天下雨了，有点累。');
  state.advance(60_000);
  const second = openChat(state);
  await second.start();
  assert.equal(second.currentEntries[0]?.event, 'moment:recall');
  assert.equal(second.currentEntries[0]?.text, '💭');
  state.advance(60_000);
  const third = openChat(state);
  await third.start({ regularMapReadingOpened: true });
  assert.equal(third.currentEntries[0]?.event, 'moment:opened-page');
  assert.equal(third.currentEntries[0]?.text, '📖');
});

test('forgetting a journal entry also forgets its memory and reaction trace', async () => {
  const state = stores();
  const chat = openChat(state);
  await chat.start();
  await chat.say('今天下雨了。');
  const player = chat.currentEntries.find(({ kind }) => kind === 'player');
  assert.ok(player);
  const reaction = chat.currentEntries.find(
    ({ kind, event }) => kind === 'reaction' && event === undefined,
  );
  assert.ok(reaction);
  await chat.forget(chat.visitId, player.id);
  assert.equal(
    chat.currentEntries.some(({ id }) => id === player.id),
    false,
  );
  assert.equal(
    state.memories.some(({ entryId }) => entryId === player.id),
    false,
  );
  assert.equal(
    state.traces.some(({ entryId }) => entryId === reaction.id),
    true,
  );
  await chat.forget(chat.visitId);
  assert.equal(state.memories.length, 0);
  assert.equal(state.traces.length, 0);
});

test('reading-history pages become note memories and can be excluded by preference', async () => {
  const state = stores();
  const pages: CafePageReader = {
    read: async (pageIds) =>
      pageIds.map((pageId) => ({
        pageId,
        title: '雨天',
        text: '窗外下雨的时候，路灯被拉得很长。',
      })),
  };
  const chat = openChat(state, { pages, readingWindow: () => ['page-rain'] });
  await chat.start();
  assert.equal(
    state.memories.some(({ kind, pageId }) => kind === 'note' && pageId === 'page-rain'),
    true,
  );
  const reaction = await chat.say('今天又下雨了');
  assert.equal(
    reaction.reaction?.matchedMemoryId,
    state.memories.find(({ kind }) => kind === 'note')?.id,
  );
  assert.equal(reaction.reaction?.action, '她想起你写过的那一页。');

  const hidden = stores({ shareReadingWindow: false });
  const hiddenChat = openChat(hidden, { pages, readingWindow: () => ['page-rain'] });
  await hiddenChat.start();
  assert.equal(
    hidden.memories.some(({ kind }) => kind === 'note'),
    false,
  );
});

test('preferences persist through the chat service', async () => {
  const state = stores();
  const chat = openChat(state);
  await chat.savePreferences({ ...state.preferences, shareMemory: false });
  assert.equal(state.preferences.shareMemory, false);
});

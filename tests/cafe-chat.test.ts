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
import type { CafeReplyTurn } from '../src/features/story/application/CafeReply.js';
import type {
  CafeNoticeState,
  CafeNoticeStore,
} from '../src/features/story/application/CafeChatPorts.js';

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
      ['girl', '你也喜欢靠窗坐吗？这边能听清雨点落在篷上的声音。'],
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
  const third = openChat(state, {
    readingWindow: () => ['map-page', 'other-page'],
    pages: {
      read: async () => [
        { pageId: 'other-page', title: '另一页', text: '' },
        { pageId: 'map-page', title: '雨夜笔记', text: '' },
      ],
    },
  });
  await third.start({ regularMapReadingOpened: true, mapReadingPageId: 'map-page' });
  assert.equal(third.currentEntries[0]?.event, 'moment:opened-page');
  assert.equal(third.currentEntries[0]?.text, '📖');
  assert.equal(third.currentEntries[1]?.text, '她注意到你翻开了她在地图上推荐的《雨夜笔记》。');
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

test('a configured model reply replaces the local reaction and records its memory and trace', async () => {
  const state = stores();
  const turns: CafeReplyTurn[] = [];
  const chat = openChat(state, {
    reply: async (turn) => {
      turns.push(turn);
      return {
        reply: '我听见你刚才那句了。',
        expression: 'smiling',
        action: '她放下杯子。',
        remember: '玩家今天读了一首诗。',
      };
    },
  });
  await chat.start();
  const result = await chat.say('今天读了一首诗。');
  assert.equal(result.reaction?.reply, '我听见你刚才那句了。');
  assert.equal(result.reaction?.expression, 'smiling');
  assert.equal(result.modelFailed, undefined);
  assert.deepEqual(
    chat.currentEntries.slice(-3).map(({ kind }) => kind),
    ['player', 'girl', 'action'],
  );
  assert.equal(
    chat.currentEntries.find(({ kind, event }) => kind === 'girl' && !event)?.text,
    '我听见你刚才那句了。',
  );
  assert.equal(state.traces.length, 1);
  assert.equal(state.traces[0]?.source, 'model');
  assert.equal(state.traces[0]?.reply, '我听见你刚才那句了。');
  assert.ok(
    state.memories.some(
      ({ kind, text }) => kind === 'remembered' && text === '玩家今天读了一首诗。',
    ),
  );
  assert.equal(turns[0]?.text, '今天读了一首诗。');
  assert.equal(turns[0]?.moment, 'first-visit');
  assert.equal(typeof turns[0]?.period, 'string');
});

test('a failing model falls back to the local statistical reaction', async () => {
  const state = stores();
  const chat = openChat(state, {
    reply: async () => {
      throw new Error('Fictional provider failure');
    },
  });
  await chat.start();
  const result = await chat.say('今天下雨了，有点累。');
  assert.equal(result.modelFailed, true);
  assert.equal(result.reaction?.emoji, '🌧️');
  assert.equal(state.traces[0]?.source, 'local');
  assert.ok(chat.currentEntries.some(({ kind, text }) => kind === 'reaction' && text === '🌧️'));
});

test('the model turn only carries memories and pages the player allows', async () => {
  const state = stores({ shareMemory: false, shareReadingWindow: false });
  const turns: CafeReplyTurn[] = [];
  const pages: CafePageReader = {
    read: async (pageIds) =>
      pageIds.map((pageId) => ({ pageId, title: '雨天', text: '窗外下雨了。' })),
  };
  const chat = openChat(state, {
    pages,
    readingWindow: () => ['page-rain'],
    reply: async (turn) => {
      turns.push(turn);
      return { reply: '嗯。', expression: 'quiet' };
    },
  });
  await chat.start();
  await chat.say('今天下雨了。');
  assert.equal(turns[0]?.memories, undefined);
  assert.equal(turns[0]?.pages, undefined);
});

test('a pending notice opens the visit at the top and replaces the recent-writing moment', async () => {
  const state = stores();
  let notice: CafeNoticeState = {
    progress: { deleted: 0, count: 1 },
    pending: {
      id: 'notice-1',
      text: '你把《雨天》里的那一段改了又改。我都看见了。',
      expression: 'looking-room',
      createdAt: 1,
      pageId: 'page-rain',
    },
  };
  const noticeStore: CafeNoticeStore = {
    read: () => notice,
    update: async (change) => {
      notice = change(notice);
    },
  };
  const chat = openChat(state, { notice: noticeStore });
  await chat.start({ hasRecentWriting: true });
  assert.deepEqual(
    chat.currentEntries.map(({ kind }) => kind),
    ['girl', 'reaction', 'action'],
  );
  assert.equal(chat.currentEntries[0]?.text, '你把《雨天》里的那一段改了又改。我都看见了。');
  assert.equal(chat.currentEntries[0]?.expression, 'looking-room');
  assert.equal(chat.currentEntries[1]?.event, 'moment:first-visit');
  assert.equal(notice.pending, undefined);
});

test('a live notice appends her line to the current visit and writes a memory', async () => {
  const state = stores();
  const chat = openChat(state);
  await chat.start();
  const visits = await chat.receiveNotice('你把刚才那一段改了又改。我都看见了。', 'looking-room');
  assert.equal(visits.at(-1)?.entries.at(-1)?.kind, 'girl');
  assert.equal(chat.currentEntries.at(-1)?.text, '你把刚才那一段改了又改。我都看见了。');
  assert.ok(
    state.memories.some(
      ({ kind, text }) => kind === 'girl-word' && text === '你把刚才那一段改了又改。我都看见了。',
    ),
  );
});

test('only distinct reading days strengthen a page and repeated cafe visits do not repeat its story', async () => {
  const state = stores();
  const day = 86_400_000;
  let lastAt = state.now();
  const deps = {
    readingWindow: () => [{ pageId: 'rain', lastAt }],
    pages: { read: async () => [{ pageId: 'rain', title: '雨：夜', text: '窗边的灯' }] },
  };
  await openChat(state, deps).start();
  const first = state.memories.find((entry) => entry.pageId === 'rain')!;
  state.advance(day);
  const idle = openChat(state, deps);
  await idle.start();
  assert.equal(idle.recalledMemory(), undefined);
  assert.equal(state.memories.find((entry) => entry.id === first.id)?.readingDays, 1);
  lastAt = state.now();
  const second = openChat(state, deps);
  await second.start();
  assert.equal(second.recalledMemory()?.id, first.id);
  assert.equal(second.recalledMemory()?.readingDays, 2);
  assert.equal(second.recalledMemory()?.title, '雨：夜');
  assert.match(second.currentEntries.at(-1)!.text, /又见到这页/);
  state.advance(day);
  lastAt = state.now();
  const quiet = openChat(state, deps);
  await quiet.start();
  assert.equal(quiet.recalledMemory(), undefined);
  state.advance(2 * day);
  const later = openChat(state, deps);
  await later.start();
  assert.equal(later.recalledMemory()?.readingDays, 3);
  await later.savePreferences({ ...state.preferences, shareReadingWindow: false });
  assert.equal(later.recalledMemory(), undefined);
  assert.deepEqual(later.pageList(), []);
});

test('a consumed map invitation gets one matching line and leaves room for other moments', async () => {
  const state = stores();
  const context = {
    regularMapReadingOpened: true,
    mapReadingAt: state.now(),
    mapReadingReason: 'structure-gap' as const,
    hasRecentWriting: true,
  };
  const first = openChat(state);
  await first.start(context);
  assert.match(first.currentEntries.at(-1)!.text, /书签/);
  state.advance(1000);
  const second = openChat(state);
  await second.start(context);
  assert.equal(second.currentEntries[0]?.event, 'moment:recent-writing');
  state.advance(1000);
  const third = openChat(state);
  await third.start(context);
  assert.equal(third.currentEntries[0]?.event, 'moment:reunion');
  assert.ok(
    third.currentEntries.some(
      (entry) => entry.kind === 'girl' && /你回来了|又见面了/.test(entry.text),
    ),
  );
});

test('forgetting the source removes her later recollection and its derived memories', async () => {
  const state = stores();
  const first = openChat(state);
  await first.start();
  await first.say('今天下雨了，有点累。');
  const player = first.currentEntries.find((entry) => entry.kind === 'player')!;
  const second = openChat(state);
  await second.start();
  assert.equal(second.recalledMemory()?.entryId, player.id);
  await second.forget(first.visitId, player.id);
  assert.equal(second.recalledMemory(), undefined);
  assert.equal(second.currentEntries.length, 0);
  assert.equal(
    state.memories.some((entry) => entry.visitId === second.visitId),
    false,
  );
});

test('turning off memory keeps the current page visible without making a lasting note', async () => {
  const state = stores({ shareMemory: false });
  const chat = openChat(state, {
    readingWindow: () => [{ pageId: 'page', lastAt: state.now() }],
    pages: { read: async () => [{ pageId: 'page', title: '日出', text: '摘录' }] },
  });
  await chat.start();
  assert.equal(chat.pageList()[0]?.title, '日出');
  assert.equal(
    state.memories.some((entry) => entry.kind === 'note'),
    false,
  );
  assert.deepEqual(chat.memoryList(), []);
});

test('a pending notice never repeats a saved title after page access is revoked', async () => {
  const state = stores({ shareReadingWindow: false });
  let notice: CafeNoticeState = {
    progress: { pageId: 'p', deleted: 0, count: 1 },
    pending: { id: 'n', text: '《旧标题》', pageId: 'p', expression: 'quiet', createdAt: 1 },
  };
  const chat = openChat(state, {
    notice: {
      read: () => notice,
      update: async (change) => {
        notice = change(notice);
      },
    },
  });
  await chat.start({ hasRecentWriting: true });
  assert.doesNotMatch(JSON.stringify(chat.currentEntries), /旧标题/);
  assert.equal(chat.currentEntries.filter((entry) => entry.kind === 'girl').length, 1);
});

test('a later visit weaves a bridge from observed changes and respects a corrected impression', async () => {
  const s = stores();
  const day = 86400000;
  const history = () => [
    {
      at: s.now() - 4 * day,
      notebooks: 2,
      links: 2,
      pages: 2,
      bridges: 0,
      oldest: null,
      newest: null,
    },
    { at: s.now() - day, notebooks: 2, links: 3, pages: 2, bridges: 1, oldest: null, newest: null },
  ];
  const snapshot = history();
  const deps = { inspiration: { history: () => snapshot } };
  const first = openChat(s, deps);
  await first.start();
  assert.equal(first.impression, undefined);
  s.advance(day);
  const next = openChat(s, deps);
  await next.start();
  assert.equal(next.impression?.theme, 'threads');
  assert.match(next.impression!.reason, /净增 1/);
  const remembered = next.currentEntries.map((e) => e.id);
  await next.correctImpression();
  assert.equal(next.impression, undefined);
  assert.equal(
    s.memories.some((e) => e.entryId && remembered.includes(e.entryId)),
    false,
  );
  assert.equal(next.currentEntries[0].event, 'dismissed:threads');
  s.advance(day);
  const later = openChat(s, deps);
  await later.start();
  assert.equal(later.impression, undefined);
});

test('a cleared observation immediately withdraws the evidence bookmark', async () => {
  const s = stores();
  const day = 86400000;
  await openChat(s).start();
  s.advance(day);
  let active = true;
  const sample = {
    at: s.now() - 3000,
    notebooks: 1,
    pages: 5,
    links: 1,
    bridges: 0,
    oldest: 2018,
    newest: 2026,
  };
  const chat = openChat(s, { inspiration: { history: () => (active ? [sample] : []) } });
  await chat.start();
  assert.equal(chat.impression?.theme, 'press');
  active = false;
  assert.equal(chat.impression, undefined);
});

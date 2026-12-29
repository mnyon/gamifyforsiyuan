import assert from 'node:assert/strict';
import test from 'node:test';
import { LocalCafeNotice } from '../src/features/story/adapters/LocalCafeNotice.js';
import {
  CafeNoticeTracker,
  cafeNoticeCooldownMs,
  cafeNoticeEditThreshold,
  cafeNoticeLine,
} from '../src/features/story/application/CafeNotice.js';
import type {
  CafeMemoryStore,
  CafeNoticeState,
  CafeNoticeStore,
} from '../src/features/story/application/CafeChatPorts.js';
import type { ReadingStateStore } from '../src/features/story/application/ReadingPorts.js';
import { emptyReadingState } from '../src/features/story/domain/ReadingState.js';
import { CafeNoticeFlow } from '../src/plugin/cafeNoticeFlow.js';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

function noticeStore(initial?: CafeNoticeState) {
  let state: CafeNoticeState = initial ?? { progress: { deleted: 0, count: 0 } };
  const store: CafeNoticeStore = {
    read: () => state,
    update: async (change) => {
      state = change(state);
    },
  };
  return {
    store,
    get state() {
      return state;
    },
  };
}

test('notice lines use the page title when known and rotate deterministically', () => {
  assert.match(cafeNoticeLine('雨天', 1), /《雨天》/);
  assert.equal(cafeNoticeLine('雨天', 1), cafeNoticeLine('雨天', 4));
  assert.notEqual(cafeNoticeLine('雨天', 1), cafeNoticeLine('雨天', 2));
  assert.match(cafeNoticeLine(undefined, 1), /刚才那一段/);
});

test('deleted characters only count on the designated page and trigger at the threshold', async () => {
  const state = noticeStore();
  const tracker = new CafeNoticeTracker({
    store: state.store,
    newId: () => 'notice-1',
    now: () => 1000,
  });
  await tracker.recordEdit({ pageId: 'other', designatedPageId: 'page-a', deleted: 500 });
  await tracker.recordEdit({ pageId: 'page-a', designatedPageId: 'page-a', deleted: 0 });
  assert.equal(state.state.progress.deleted, 0);
  assert.equal(
    await tracker.recordEdit({
      pageId: 'page-a',
      designatedPageId: 'page-a',
      deleted: 60,
      title: '雨天',
    }),
    undefined,
  );
  assert.equal(state.state.progress.deleted, 60);
  assert.equal(
    await tracker.recordEdit({
      pageId: 'page-a',
      designatedPageId: 'page-a',
      deleted: 50,
      title: '雨天',
    }),
    undefined,
  );
  assert.equal(state.state.progress.deleted, 110);
  const triggered = await tracker.recordEdit({
    pageId: 'page-a',
    designatedPageId: 'page-a',
    deleted: 10,
    title: '雨天',
  });
  assert.equal(state.state.progress.deleted, 0);
  assert.equal(state.state.progress.count, 1);
  assert.equal(state.state.progress.lastTriggeredAt, 1000);
  assert.deepEqual(triggered, {
    id: 'notice-1',
    text: '《雨天》里的那一段，你又动过笔了。我有时也会为了半句话，坐上好一会儿。',
    expression: 'looking-room',
    createdAt: 1000,
    pageId: 'page-a',
  });
  assert.equal(
    triggered?.text.length,
    '《雨天》里的那一段，你又动过笔了。我有时也会为了半句话，坐上好一会儿。'.length,
  );
  assert.ok(cafeNoticeEditThreshold >= 100);
});

test('cooldown holds new notices back and a later trigger refreshes the single pending line', async () => {
  let now = 1000;
  let next = 0;
  const state = noticeStore();
  const tracker = new CafeNoticeTracker({
    store: state.store,
    newId: () => 'notice-' + ++next,
    now: () => now,
  });
  const input = { pageId: 'page-a', designatedPageId: 'page-a', deleted: 120, title: '雨天' };
  assert.equal((await tracker.recordEdit(input))?.id, 'notice-1');
  now += cafeNoticeCooldownMs - 1;
  assert.equal(await tracker.recordEdit(input), undefined);
  assert.equal(state.state.pending?.id, 'notice-1');
  now += 1;
  const refreshed = await tracker.recordEdit(input);
  assert.equal(refreshed?.id, 'notice-2');
  assert.equal(state.state.pending?.id, 'notice-2');
  assert.equal(state.state.progress.count, 2);
  assert.notEqual(
    refreshed?.text,
    '《雨天》里的那一段，你又动过笔了。我有时也会为了半句话，坐上好一会儿。',
  );
  await tracker.clearPending('notice-2');
  assert.equal(state.state.pending, undefined);
});

test('adding text and replacing text count toward the same notice threshold', async () => {
  const state = noticeStore({ progress: { pageId: 'page-a', deleted: 20, count: 0 } });
  const tracker = new CafeNoticeTracker({ store: state.store, newId: () => 'notice-1' });
  const pageId = 'page-a';
  assert.equal(await tracker.recordEdit({ pageId, deleted: 0, inserted: 70 }), undefined);
  assert.equal(state.state.progress.inserted, 70);
  assert.equal((await tracker.recordEdit({ pageId, deleted: 10, inserted: 20 }))?.id, 'notice-1');
  assert.equal(state.state.progress.inserted, undefined);

  const clean = noticeStore();
  const additions = new CafeNoticeTracker({ store: clean.store, newId: () => 'notice-2' });
  assert.equal((await additions.recordEdit({ pageId, deleted: 0, inserted: 120 }))?.id, 'notice-2');
});

test('changing the designated page resets progress but keeps the cooldown', async () => {
  let now = 1000;
  const state = noticeStore();
  const tracker = new CafeNoticeTracker({ store: state.store, newId: () => 'n', now: () => now });
  await tracker.recordEdit({ pageId: 'page-a', designatedPageId: 'page-a', deleted: 80 });
  await tracker.recordEdit({ pageId: 'page-b', designatedPageId: 'page-b', deleted: 80 });
  assert.equal(state.state.progress.pageId, 'page-b');
  assert.equal(state.state.progress.deleted, 80);
  now += 10;
  const triggered = await tracker.recordEdit({
    pageId: 'page-b',
    designatedPageId: 'page-b',
    deleted: 40,
  });
  assert.equal(triggered?.id, 'n');
  now += 20;
  await tracker.recordEdit({ pageId: 'page-c', designatedPageId: 'page-c', deleted: 120 });
  assert.equal(state.state.progress.pageId, 'page-c');
  assert.equal(state.state.progress.deleted, 120);
  assert.equal(state.state.progress.count, 1);
});

test('pending notices can be consumed exactly once', async () => {
  const state = noticeStore();
  const tracker = new CafeNoticeTracker({ store: state.store, newId: () => 'n', now: () => 1 });
  await tracker.recordEdit({ pageId: 'page-a', deleted: 120 });
  assert.equal(tracker.pending?.id, 'n');
  assert.equal((await tracker.consumePending())?.id, 'n');
  assert.equal(await tracker.consumePending(), undefined);
  assert.equal(tracker.pending, undefined);
});

test('local notice store defaults safely and rejects corrupt data', () => {
  const storage = memoryStorage();
  const store = new LocalCafeNotice('workspace', storage);
  assert.deepEqual(store.read(), { progress: { deleted: 0, count: 0 } });
  storage.data.set(
    'workspace:cafe-notice',
    JSON.stringify({
      version: 1,
      progress: { pageId: 'page-a', deleted: 10, count: 1 },
      pending: { id: 'n', text: '她把书翻开了。', expression: 'looking-room', createdAt: 2 },
    }),
  );
  assert.deepEqual(store.read().pending?.text, '她把书翻开了。');
  storage.data.set('workspace:cafe-notice', JSON.stringify({ version: 2, progress: {} }));
  assert.throws(() => store.read(), /咖啡屋提示格式不正确/);
  storage.data.set(
    'workspace:cafe-notice',
    JSON.stringify({ version: 1, progress: { deleted: -1, count: 0 } }),
  );
  assert.throws(() => store.read(), /咖啡屋提示格式不正确/);
});

test('edit flow uses the map invitation page, title memory and live delivery', async () => {
  const state = emptyReadingState();
  state.presence.map['cafe-regular'] = {
    characterId: 'cafe-regular',
    item: {
      id: 'item-1',
      characterId: 'cafe-regular',
      pageId: 'page-a',
      reason: 'emotional',
      score: 0.8,
    },
    selectedAt: 1,
  };
  const readingStore: ReadingStateStore = {
    read: () => state,
    update: async (change) => {
      change(state);
    },
  };
  const memory: Pick<CafeMemoryStore, 'read'> = {
    read: () => [
      {
        id: 'm1',
        kind: 'note',
        text: '雨天：窗外下雨的时候，路灯被拉得很长。',
        source: 'reading',
        tags: ['下雨'],
        importance: 0.4,
        createdAt: 1,
        pageId: 'page-a',
      },
    ],
  };
  const notices = noticeStore();
  const tracker = new CafeNoticeTracker({
    store: notices.store,
    newId: () => 'notice-1',
    cooldownMs: 0,
  });
  let deliverResult = true;
  const delivered: unknown[] = [];
  let refreshed = 0;
  const host = {
    now: () => 1,
    report: (error: unknown) => assert.fail(String(error)),
    view: {
      cafeNoticeUi: {
        deliver: async (pending: { text: string }) => {
          delivered.push(pending.text);
          return deliverResult;
        },
        refresh: () => {
          refreshed++;
        },
      },
    },
  };
  let shareReadingWindow = true;
  const flow = new CafeNoticeFlow(host, readingStore, tracker, memory, {
    read: () => ({
      shareMemory: true,
      shareReadingWindow,
      developerTools: false,
      replyEnabled: true,
    }),
  });
  flow.recordEdits('page-b', [{ id: 'block-b', inserted: 0, deleted: 120 }]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(delivered.length, 0);

  flow.recordEdits('page-a', [{ id: 'block-a', inserted: 5, deleted: 120 }]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(delivered.length, 1);
  assert.match(String(delivered[0]), /《雨天》/);
  assert.equal(notices.state.pending, undefined);
  assert.equal(refreshed, 1);

  shareReadingWindow = false;
  deliverResult = false;
  flow.recordEdits('page-a', [{ id: 'block-a', inserted: 0, deleted: 120 }]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(delivered.length, 2);
  assert.doesNotMatch(String(delivered[1]), /雨天/);
  assert.ok(notices.state.pending);
  assert.equal(refreshed, 2);
});

test('quiet mode skips collection and natural mode spaces notices across twelve hours', async () => {
  const { store } = noticeStore();
  let now = 1;
  let cadence: 'quiet' | 'natural' | 'lively' = 'quiet';
  const tracker = new CafeNoticeTracker({
    store,
    newId: () => String(now),
    now: () => now,
    cadence: () => cadence,
  });
  const edit = { pageId: 'x', deleted: 200 };
  assert.equal(await tracker.recordEdit(edit), undefined);
  assert.equal(store.read().progress.count, 0);
  cadence = 'natural';
  assert.ok(await tracker.recordEdit(edit));
  now += 4 * 3600000;
  assert.equal(await tracker.recordEdit(edit), undefined);
  cadence = 'lively';
  assert.ok(await tracker.recordEdit(edit));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { CafeNoticeState } from '../src/features/story/application/CafeChatPorts.js';
import type { CafeOpeningReplyTurn } from '../src/features/story/application/CafeReply.js';
import { fakeReplyPort, openChat, stores } from './fixtures/cafe-rich-chat.js';

test('quick re-entry enriches while pending notices and authored chronicle scenes stay local', async () => {
  const quick = stores({ richReplyEnabled: true });
  await openChat(quick).start();
  quick.advance(60_000);
  let quickCalls = 0;
  const quickTurns: CafeOpeningReplyTurn[] = [];
  const second = openChat(quick, {
    richReply: fakeReplyPort(quickTurns),
    replyQuota: {
      consume: async () => {
        quickCalls++;
        return true;
      },
    },
  });
  await second.start();
  assert.ok(second.currentEntries.some((entry) => entry.kind === 'girl'));
  await second.enrichOpening();
  assert.equal(quickCalls, 1);
  assert.equal(quickTurns[0]?.moment, 'reunion');

  const pendingState = stores({ richReplyEnabled: true });
  let notice: CafeNoticeState = {
    progress: { pageId: 'p', deleted: 0, count: 1 },
    pending: { id: 'n', text: '刚才那一页，你又写了一会儿。', expression: 'quiet', createdAt: 1 },
  };
  let pendingCalls = 0;
  const pending = openChat(pendingState, {
    notice: {
      read: () => notice,
      update: async (change) => {
        notice = change(notice);
      },
    },
    richReply: fakeReplyPort([]),
    replyQuota: {
      consume: async () => {
        pendingCalls++;
        return true;
      },
    },
  });
  await pending.start({ hasRecentWriting: true });
  await pending.enrichOpening();
  assert.equal(pendingCalls, 0);

  const story = stores({ richReplyEnabled: true });
  await openChat(story).start();
  const day = 86_400_000;
  story.advance(day);
  const history = [
    {
      at: story.now() - 4 * day,
      notebooks: 2,
      links: 2,
      pages: 2,
      bridges: 0,
      oldest: null,
      newest: null,
    },
    {
      at: story.now() - day,
      notebooks: 2,
      links: 3,
      pages: 2,
      bridges: 1,
      oldest: null,
      newest: null,
    },
  ];
  let storyCalls = 0;
  const chronicle = openChat(story, {
    inspiration: { history: () => history },
    richReply: fakeReplyPort([]),
    replyQuota: {
      consume: async () => {
        storyCalls++;
        return true;
      },
    },
  });
  await chronicle.start();
  assert.equal(chronicle.impression?.theme, 'threads');
  await chronicle.enrichOpening();
  assert.equal(storyCalls, 0);
});

test('recent-writing and opened-page openings also enrich once', async () => {
  for (const context of [
    { hasRecentWriting: true },
    {
      regularMapReadingOpened: true,
      mapReadingPageId: 'p',
      mapReadingAt: new Date(2026, 11, 13, 13).getTime(),
      mapReadingReason: 'emotional' as const,
    },
  ]) {
    const state = stores({ richReplyEnabled: true });
    const turns: CafeOpeningReplyTurn[] = [];
    const chat = openChat(state, {
      richReply: fakeReplyPort(turns),
      replyQuota: { consume: async () => true },
      pages: { read: async () => [{ pageId: 'p', title: '书签', text: '一页短文' }] },
    });
    await chat.start(context);
    await chat.enrichOpening();
    assert.equal(turns.length, 1);
  }
});

test('recall and ordinary reunion openings enrich with their own moment labels', async () => {
  const recalled = stores({ richReplyEnabled: true });
  const first = openChat(recalled);
  await first.start();
  await first.say('今天下雨了，有点累。');
  recalled.advance(86_400_000);
  const recallTurns: CafeOpeningReplyTurn[] = [];
  const recallChat = openChat(recalled, {
    richReply: fakeReplyPort(recallTurns),
    replyQuota: { consume: async () => true },
  });
  await recallChat.start();
  assert.equal(recallChat.currentEntries[0]?.event, 'moment:recall');
  await recallChat.enrichOpening();
  assert.equal(recallTurns[0]?.moment, 'recall');

  const reunited = stores({ richReplyEnabled: true });
  await openChat(reunited).start();
  reunited.advance(7 * 3_600_000);
  const reunionTurns: CafeOpeningReplyTurn[] = [];
  const reunionChat = openChat(reunited, {
    richReply: fakeReplyPort(reunionTurns),
    replyQuota: { consume: async () => true },
  });
  await reunionChat.start();
  assert.equal(reunionChat.currentEntries[0]?.event, 'moment:reunion');
  await reunionChat.enrichOpening();
  assert.equal(reunionTurns[0]?.moment, 'reunion');
});

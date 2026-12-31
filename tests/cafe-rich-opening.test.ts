import assert from 'node:assert/strict';
import test from 'node:test';
import type { CafeRichReplyFailure } from '../src/features/story/application/CafeChatPorts.js';
import {
  CafeModelRequestError,
  type CafeOpeningReplyTurn,
} from '../src/features/story/application/CafeReply.js';
import { fakeReplyPort, openChat, stores } from './fixtures/cafe-rich-chat.js';

test('an enabled rich opening replaces only her draft, keeps the local action and writes no new memory', async () => {
  const state = stores({ richReplyEnabled: true });
  await state.memory.update(() => [
    {
      id: 'old-memory',
      kind: 'remembered',
      text: '上次说到窗边的雨。',
      source: 'conversation',
      tags: ['雨'],
      importance: 0.7,
      createdAt: state.now() - 86_400_000,
      visitId: 'older-visit',
    },
  ]);
  const turns: CafeOpeningReplyTurn[] = [];
  const reply = fakeReplyPort(turns);
  let consumed = 0;
  const chat = openChat(state, {
    richReply: reply,
    replyQuota: {
      consume: async () => {
        consumed++;
        return true;
      },
    },
    pages: { read: async () => [{ pageId: 'p', title: '雨夜', text: '窗外的雨水落在屋檐。' }] },
    readingWindow: () => [{ pageId: 'p', lastAt: state.now() }],
  });
  await chat.start();
  const before = chat.currentEntries;
  const voice = before.find((entry) => entry.event === 'opening-voice')!;
  const action = before.find((entry) => entry.kind === 'action')!;
  assert.match(voice.text, /靠窗/);
  await chat.enrichOpening();
  assert.equal(reply.readyCalls, 1);
  assert.equal(consumed, 1);
  assert.equal(turns[0]?.moment, 'first-visit');
  assert.equal(turns[0]?.action, action.text);
  assert.equal(turns[0]?.draft, voice.text);
  assert.ok(turns[0]?.memories?.some((entry) => entry.text.includes('雨')));
  assert.equal(turns[0]?.pages?.[0]?.title, '雨夜');
  const after = chat.currentEntries;
  assert.equal(after.length, before.length);
  assert.equal(after.find((entry) => entry.id === action.id)?.text, action.text);
  assert.equal(after.find((entry) => entry.id === voice.id)?.text, '窗外像有人慢慢翻过一页。');
  assert.equal(after.find((entry) => entry.id === voice.id)?.expression, 'smiling');
  assert.equal(after.filter((entry) => entry.kind === 'action').length, 1);
  const openingMemories = state.memories.filter((entry) => entry.entryId === voice.id);
  assert.equal(openingMemories.length, 1);
  assert.equal(openingMemories[0]?.text, '窗外像有人慢慢翻过一页。');
  assert.equal(
    state.memories.some((entry) => entry.kind === 'remembered' && entry.text.includes('不应写入')),
    false,
  );
  assert.equal(state.traces.at(-1)?.source, 'openai-compatible');
  assert.equal(state.traces.at(-1)?.reply, '窗外像有人慢慢翻过一页。');
});

test('rich replies stay idle when disabled, before configuration is ready, or after the daily quota is spent', async () => {
  for (const scenario of ['disabled', 'not-ready', 'quota'] as const) {
    const state = stores({ richReplyEnabled: scenario !== 'disabled' });
    const turns: CafeOpeningReplyTurn[] = [];
    const reply = fakeReplyPort(turns, { ready: scenario !== 'not-ready' });
    let consumed = 0;
    const chat = openChat(state, {
      richReply: reply,
      replyQuota: {
        consume: async () => {
          consumed++;
          return scenario !== 'quota';
        },
      },
    });
    await chat.start();
    const before = chat.currentEntries.map((entry) => ({ ...entry }));
    await chat.enrichOpening();
    assert.deepEqual(chat.currentEntries, before);
    assert.equal(turns.length, 0);
    if (scenario === 'disabled') {
      assert.equal(reply.readyCalls, 0);
      assert.equal(consumed, 0);
    } else if (scenario === 'not-ready') {
      assert.equal(reply.readyCalls, 1);
      assert.equal(consumed, 0);
    } else {
      assert.equal(reply.readyCalls, 1);
      assert.equal(consumed, 1);
    }
  }
});

test('a failed model request keeps local words and reports only a sanitized diagnostic', async () => {
  const state = stores({ richReplyEnabled: true });
  const turns: CafeOpeningReplyTurn[] = [];
  const failures: CafeRichReplyFailure[] = [];
  const reply = fakeReplyPort(turns, {
    reply: async () => {
      state.advance(25);
      throw new CafeModelRequestError('http', 503);
    },
  });
  const chat = openChat(state, {
    richReply: reply,
    replyQuota: { consume: async () => true },
    onRichReplyFailed: (failure) => failures.push(failure),
  });
  await chat.start();
  const before = chat.currentEntries.map((entry) => ({ ...entry }));
  await chat.enrichOpening();
  assert.deepEqual(chat.currentEntries, before);
  assert.deepEqual(failures, [
    { moment: 'first-visit', kind: 'http', status: 503, durationMs: 25 },
  ]);
});

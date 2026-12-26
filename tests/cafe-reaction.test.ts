import assert from 'node:assert/strict';
import test from 'node:test';
import type { CafeMemoryEntry } from '../src/features/story/domain/CafeMemory.js';
import {
  cafeEmotionScore,
  reactToCafeMessage,
  resolveCafeOpening,
} from '../src/features/story/domain/CafeReaction.js';

const noon = new Date(2026, 11, 13, 14, 0, 0).getTime();

function memory(overrides: Partial<CafeMemoryEntry> = {}): CafeMemoryEntry {
  return {
    id: 'memory-1',
    kind: 'player-word',
    text: '窗外下雨的时候，路灯被拉得很长。',
    source: 'conversation',
    tags: ['下雨'],
    importance: 0.7,
    createdAt: noon - 1000,
    visitId: 'visit-old',
    entryId: 'entry-old',
    ...overrides,
  };
}

test('emotion words score a message and pick a matching expression', () => {
  assert.deepEqual(cafeEmotionScore('我今天特别开心，太好了！'), { emotion: 'joy', score: 2 });
  const joy = reactToCafeMessage({
    text: '我今天特别开心，太好了！',
    now: noon,
    memories: [],
    pages: [],
  });
  assert.equal(joy.expression, 'smiling');
  assert.equal(joy.emoji, '🙂');
  const affection = reactToCafeMessage({ text: '我喜欢你', now: noon, memories: [], pages: [] });
  assert.equal(affection.expression, 'shy-blush');
  assert.equal(affection.emoji, '😊');
});

test('a concrete topic wins the emoji while a single emotion word still shapes the face', () => {
  const reaction = reactToCafeMessage({
    text: '今天下雨了，有点累。',
    now: noon,
    memories: [],
    pages: [],
  });
  assert.equal(reaction.emotion, 'tired');
  assert.equal(reaction.expression, 'quiet');
  assert.equal(reaction.emoji, '🌧️');
  assert.ok(reaction.keywords.includes('下雨'));
});

test('questions and greetings react without inventing a topic', () => {
  const question = reactToCafeMessage({
    text: '你在读什么书？',
    now: noon,
    memories: [],
    pages: [],
  });
  assert.equal(question.expression, 'looking-room');
  assert.equal(question.emoji, '📖');
  const greeting = reactToCafeMessage({ text: '你好', now: noon, memories: [], pages: [] });
  assert.equal(greeting.expression, 'smiling');
  assert.equal(greeting.emoji, '☕');
});

test('a neutral message falls back to the time of day', () => {
  const afternoon = reactToCafeMessage({ text: '嗯。', now: noon, memories: [], pages: [] });
  assert.equal(afternoon.expression, 'quiet');
  assert.equal(afternoon.emoji, '☕');
  const night = new Date(2026, 11, 13, 23, 0, 0).getTime();
  assert.equal(
    reactToCafeMessage({ text: '嗯。', now: night, memories: [], pages: [] }).emoji,
    '🌙',
  );
});

test('similar past words trigger a recall action and record the matched memory', () => {
  const reaction = reactToCafeMessage({
    text: '今天又下雨了',
    now: noon,
    memories: [memory()],
    pages: [],
    currentVisitId: 'visit-new',
  });
  assert.equal(reaction.matchedMemoryId, 'memory-1');
  assert.equal(reaction.action, '她想起你上次说过的话。');
  assert.ok((reaction.similarity ?? 0) > 0.18);
  const sameVisit = reactToCafeMessage({
    text: '今天又下雨了',
    now: noon,
    memories: [memory({ visitId: 'visit-new' })],
    pages: [],
    currentVisitId: 'visit-new',
  });
  assert.equal(sameVisit.action, '她想起你刚才说过的话。');
});

test('a matching reading-window page triggers a page recall', () => {
  const reaction = reactToCafeMessage({
    text: '今天又下雨了',
    now: noon,
    memories: [],
    pages: [{ pageId: 'page-rain', title: '雨天', text: '窗外下雨的时候，路灯被拉得很长。' }],
  });
  assert.equal(reaction.matchedPageId, 'page-rain');
  assert.equal(reaction.action, '她想起你写过的那一页。');
  assert.equal(reaction.emoji, '🌧️');
});

test('opening moments follow presence, memory and visit history', () => {
  assert.equal(
    resolveCafeOpening({ now: noon, hasPriorVisit: false, memories: [] })?.id,
    'first-visit',
  );
  assert.equal(
    resolveCafeOpening({
      now: noon,
      hasPriorVisit: true,
      lastVisitAt: noon - 60_000,
      memories: [],
    })?.id,
    'reunion',
  );
  assert.equal(
    resolveCafeOpening({
      now: noon,
      hasPriorVisit: true,
      lastVisitAt: noon - 60_000,
      memories: [memory({ importance: 0.5 })],
    })?.id,
    'reunion',
  );
  assert.equal(
    resolveCafeOpening({
      now: noon,
      hasPriorVisit: true,
      lastVisitAt: noon - 60_000,
      memories: [memory()],
    })?.id,
    'recall',
  );
  assert.equal(
    resolveCafeOpening({
      now: noon,
      hasPriorVisit: true,
      lastVisitAt: noon - 60_000,
      memories: [memory()],
      hasRecentWriting: true,
    })?.id,
    'recent-writing',
  );
  assert.equal(
    resolveCafeOpening({
      now: noon,
      hasPriorVisit: true,
      lastVisitAt: noon - 60_000,
      memories: [memory()],
      hasRecentWriting: true,
      regularMapReadingOpened: true,
    })?.id,
    'opened-page',
  );
});

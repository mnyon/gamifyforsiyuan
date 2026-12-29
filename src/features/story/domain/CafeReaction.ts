import type { CafeMemoryEntry, CafePageExcerpt } from './CafeMemory.js';
import { recallCafeMemory } from './CafeMemory.js';
import {
  cafeEmotionScore,
  dominantTopic,
  isGreeting,
  isQuestion,
  isSurprise,
  type CafeEmotion,
} from './CafeEmotion.js';
import { periodAt, type DayPeriod } from './ReadingSchedule.js';
import { extractKeywords, rankBySimilarity, tokenize } from './TextStatistics.js';

export type { CafeEmotion, CafeEmotionScore } from './CafeEmotion.js';
export { cafeEmotionScore } from './CafeEmotion.js';

export const cafeExpressions = [
  'quiet',
  'smiling',
  'shy-blush',
  'surprised',
  'looking-room',
] as const;
export type CafeExpression = (typeof cafeExpressions)[number];

export type CafeMomentId = 'first-visit' | 'reunion' | 'recall' | 'opened-page' | 'recent-writing';

export interface CafeReactionInput {
  text: string;
  now: number;
  memories: readonly CafeMemoryEntry[];
  pages: readonly CafePageExcerpt[];
  excludeEntryId?: string;
  currentVisitId?: string;
}

export interface CafeReaction {
  expression: CafeExpression;
  emoji: string;
  action?: string;
  reply?: string;
  emotion: CafeEmotion;
  emotionScore: number;
  keywords: readonly string[];
  matchedMemoryId?: string;
  matchedPageId?: string;
  similarity?: number;
}

export interface CafeOpeningInput {
  now: number;
  hasPriorVisit: boolean;
  lastVisitAt?: number;
  memories: readonly CafeMemoryEntry[];
  regularMapReadingOpened?: boolean;
  mapReadingTitle?: string;
  hasRecentWriting?: boolean;
}

export interface CafeOpening {
  memory?: CafeMemoryEntry;
  id: CafeMomentId;
  expression: CafeExpression;
  emoji: string;
  action: string;
}

export const cafeReunionGapMs = 6 * 60 * 60 * 1000;
export const cafeRecallImportance = 0.6;

const emotionReactions: Readonly<
  Record<Exclude<CafeEmotion, 'neutral'>, { expression: CafeExpression; emoji: string }>
> = {
  joy: { expression: 'smiling', emoji: '🙂' },
  affection: { expression: 'shy-blush', emoji: '😊' },
  sadness: { expression: 'quiet', emoji: '🫂' },
  anxiety: { expression: 'quiet', emoji: '🫂' },
  anger: { expression: 'quiet', emoji: '🫂' },
  tired: { expression: 'quiet', emoji: '😌' },
};

const periodEmoji: Readonly<Record<DayPeriod, string>> = {
  dawn: '🌤️',
  afternoon: '☕',
  dusk: '🌆',
  night: '🌙',
};

interface RecallMatch {
  memory?: CafeMemoryEntry;
  page?: CafePageExcerpt;
  similarity: number;
}

function bestRecall(input: CafeReactionInput): RecallMatch | undefined {
  const memory = recallCafeMemory(input.text, input.memories, {
    excludeEntryId: input.excludeEntryId,
    limit: 1,
    minSimilarity: 0.18,
  })[0];
  const page = rankBySimilarity(
    input.text,
    input.pages.map((item) => ({ id: item.pageId, text: item.title + ' ' + item.text })),
  ).find((match) => match.similarity >= 0.18 && match.shared.length > 0);
  if (memory && (!page || memory.similarity >= page.similarity || memory.entry.pageId === page.id))
    return { memory: memory.entry, similarity: memory.similarity };
  if (page) {
    const matched = input.pages.find((item) => item.pageId === page.id);
    if (matched) return { page: matched, similarity: page.similarity };
  }
  return undefined;
}

/** Pick a model-free reaction from emotion, topic, recall and time-of-day statistics. */
export function reactToCafeMessage(input: CafeReactionInput): CafeReaction {
  const tokens = tokenize(input.text);
  const emotion = cafeEmotionScore(input.text);
  const topic = dominantTopic(input.text, tokens);
  const recall = bestRecall(input);
  const corpus = [
    ...input.memories.map((entry) => entry.text),
    ...input.pages.map((page) => page.title + ' ' + page.text),
  ];
  const keywords = extractKeywords(input.text, corpus, 4);
  let expression: CafeExpression = 'quiet';
  if (emotion.emotion !== 'neutral') expression = emotionReactions[emotion.emotion].expression;
  else if (isQuestion(input.text)) expression = 'looking-room';
  else if (isSurprise(input.text)) expression = 'surprised';
  else if (isGreeting(input.text)) expression = 'smiling';
  let emoji: string;
  if (emotion.emotion !== 'neutral' && emotion.score >= 2)
    emoji = emotionReactions[emotion.emotion].emoji;
  else if (topic) emoji = topic;
  else if (emotion.emotion !== 'neutral') emoji = emotionReactions[emotion.emotion].emoji;
  else if (recall?.memory?.kind === 'note' || recall?.memory?.pageId || recall?.page) emoji = '📖';
  else if (recall) emoji = '💭';
  else emoji = periodEmoji[periodAt(input.now).period];
  let action: string | undefined;
  if (recall?.memory) {
    const entry = recall.memory;
    action =
      entry.kind === 'note' || entry.pageId
        ? '她想起你写过的那一页。'
        : entry.visitId && entry.visitId !== input.currentVisitId
          ? '她想起你上次说过的话。'
          : '她想起你刚才说过的话。';
  } else if (recall?.page) action = '她想起你写过的那一页。';
  return {
    expression,
    emoji,
    ...(action && { action }),
    emotion: emotion.emotion,
    emotionScore: emotion.score,
    keywords,
    ...(recall?.memory && { matchedMemoryId: recall.memory.id }),
    ...(recall?.page && { matchedPageId: recall.page.pageId }),
    ...(recall && { similarity: recall.similarity }),
  };
}

/** Decide which authored moment opens a visit; the model layer later renders its words. */
export function resolveCafeOpening(input: CafeOpeningInput): CafeOpening | undefined {
  if (input.regularMapReadingOpened)
    return {
      id: 'opened-page',
      expression: 'smiling',
      emoji: '📖',
      action: input.mapReadingTitle?.trim()
        ? `她注意到你翻开了她在地图上推荐的《${input.mapReadingTitle.trim()}》。`
        : '她注意到你翻开了她在地图上推荐的那一页。',
    };
  if (input.hasRecentWriting)
    return {
      id: 'recent-writing',
      expression: 'looking-room',
      emoji: '✍️',
      action: '她看见你最近又写了一些。',
    };
  if (input.hasPriorVisit) {
    const memory = [...input.memories]
      .filter(
        (entry) =>
          entry.importance >= cafeRecallImportance &&
          (entry.lastRecalledAt === undefined ||
            input.now - entry.lastRecalledAt >= 3 * 86_400_000) &&
          (entry.kind === 'player-word' || entry.kind === 'note' || entry.kind === 'remembered'),
      )
      .sort(
        (left, right) =>
          (left.lastRecalledAt ?? 0) - (right.lastRecalledAt ?? 0) ||
          right.importance - left.importance ||
          (right.lastReadAt ?? right.createdAt) - (left.lastReadAt ?? left.createdAt),
      )[0];
    if (memory)
      return memory.kind === 'note' || memory.pageId
        ? {
            id: 'recall',
            memory,
            expression: 'smiling',
            emoji: '📖',
            action: '她想起你翻过的那一页。',
          }
        : {
            id: 'recall',
            memory,
            expression: 'quiet',
            emoji: '💭',
            action:
              memory.kind === 'remembered'
                ? '她想起以前记下的一件事。'
                : '她从书里抽出一张折过的纸。',
          };
    const waited =
      input.lastVisitAt !== undefined && input.now - input.lastVisitAt >= cafeReunionGapMs;
    return {
      id: 'reunion',
      expression: 'smiling',
      emoji: '🙂',
      action: waited ? '她抬头看见了你，像是等了一会儿。' : '她朝你笑了笑。',
    };
  }
  return {
    id: 'first-visit',
    expression: 'looking-room',
    emoji: '☕',
    action: '她抬头看见了你，把杯子往旁边挪了挪。',
  };
}

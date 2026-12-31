import type { CafeReaction } from '../domain/CafeReaction.js';
import type { CafeReactionTrace } from './CafeChatPorts.js';

/** One reaction trace: local statistics plus the chosen reply source and output. */
export function createCafeTrace(input: {
  id: string;
  visitId: string;
  entryId: string;
  at: number;
  text: string;
  local: CafeReaction;
  source: 'local' | 'model' | 'openai-compatible';
  expression: string;
  emoji: string;
  reply?: string;
  action?: string;
}): CafeReactionTrace {
  const { local } = input;
  return {
    id: input.id,
    visitId: input.visitId,
    entryId: input.entryId,
    at: input.at,
    text: input.text,
    source: input.source,
    ...(input.reply && { reply: input.reply }),
    emotion: local.emotion,
    emotionScore: local.emotionScore,
    keywords: local.keywords,
    ...(local.matchedMemoryId && { matchedMemoryId: local.matchedMemoryId }),
    ...(local.matchedPageId && { matchedPageId: local.matchedPageId }),
    ...(local.similarity !== undefined && { similarity: local.similarity }),
    expression: input.expression,
    emoji: input.emoji,
    ...(input.action && { action: input.action }),
  };
}

import type { CafeReactionTrace } from '../application/CafeChatPorts.js';
import type { CafeMemoryEntry, CafePageExcerpt } from '../domain/CafeMemory.js';

const emotionLabels: Readonly<Record<string, string>> = {
  joy: '开心',
  affection: '亲近',
  sadness: '难过',
  anxiety: '担心',
  anger: '生气',
  tired: '疲惫',
  neutral: '平静',
};

/** Plain-language account of what the local reaction used for one reply. */
export function describeCafeTrace(
  trace: CafeReactionTrace,
  memories: readonly CafeMemoryEntry[],
  pages: readonly CafePageExcerpt[],
): readonly string[] {
  const lines = [`本轮输入：${trace.text}`];
  const emotion = emotionLabels[trace.emotion] ?? trace.emotion;
  lines.push(trace.emotionScore ? `情绪：${emotion}（${trace.emotionScore}）` : `情绪：${emotion}`);
  if (trace.keywords.length) lines.push(`关键词：${trace.keywords.join('、')}`);
  const memory = trace.matchedMemoryId
    ? memories.find((entry) => entry.id === trace.matchedMemoryId)
    : undefined;
  if (memory?.pageId) {
    const page = pages.find((item) => item.pageId === memory.pageId);
    lines.push(`页面：${page?.title ?? memory.pageId}`);
  } else if (memory) lines.push(`记忆：${memory.text}`);
  else if (trace.matchedPageId) {
    const page = pages.find((item) => item.pageId === trace.matchedPageId);
    lines.push(`页面：${page?.title ?? trace.matchedPageId}`);
  } else lines.push('记忆：没有命中');
  const source =
    trace.source === 'openai-compatible'
      ? 'OpenAI-compatible API'
      : trace.source === 'model'
        ? '思源 AI'
        : '本地统计';
  lines.push(`来源：${source}`);
  lines.push(
    trace.source === 'model' || trace.source === 'openai-compatible'
      ? `回应：${trace.expression} · ${trace.reply ?? ''}${trace.action ? ' · ' + trace.action : ''}`
      : `回应：${trace.expression} · ${trace.emoji}${trace.action ? ' · ' + trace.action : ''}`,
  );
  return lines;
}

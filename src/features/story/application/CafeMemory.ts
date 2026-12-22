import type { CafeReplyTurn } from './CafeReply.js';
import type { CafeVisit } from './CafeJournal.js';

const RECENT_SCENE_LIMIT = 12;
const LONG_TERM_MEMORY_LIMIT = 8;
const MEMORY_TEXT_LIMIT = 80;

export interface CafeReplyMemoryContext {
  scene: CafeReplyTurn['scene'];
  memories: readonly string[];
}

function compact(text: string): string {
  return text.length <= MEMORY_TEXT_LIMIT ? text : text.slice(0, MEMORY_TEXT_LIMIT - 1) + '…';
}

function currentEntries(visits: readonly CafeVisit[], visitId: string) {
  return visits.find(({ id }) => id === visitId)?.entries ?? [];
}

/** Deterministic memory projection; no line is invented or model-generated. */
export function cafeReplyMemoryContext(
  visits: readonly CafeVisit[],
  currentVisitId: string,
): CafeReplyMemoryContext {
  const scene = currentEntries(visits, currentVisitId)
    .filter(({ kind }) => kind !== 'action')
    .slice(-RECENT_SCENE_LIMIT)
    .map(({ kind, text }) => ({
      author: (kind === 'girl' ? '少女' : '你') as '少女' | '你',
      text,
    }));

  const previous = visits
    .filter(({ id }) => id !== currentVisitId)
    .flatMap(({ entries }) => entries)
    .reverse();
  const choices: string[] = [];
  const seenChoices = new Set<string>();
  for (const entry of previous) {
    if (!entry.event || seenChoices.has(entry.event)) continue;
    seenChoices.add(entry.event);
    choices.push('玩家选择过：' + compact(entry.text));
    if (choices.length === 4) break;
  }
  const spoken: string[] = [];
  for (const entry of previous) {
    if (entry.kind !== 'player' || entry.event || spoken.length >= 4) continue;
    spoken.push('玩家说过：' + compact(entry.text));
  }
  const memories = [...choices, ...spoken].slice(0, LONG_TERM_MEMORY_LIMIT);
  return { scene, memories };
}

export function sameCafeReplyMemoryContext(
  first: CafeReplyMemoryContext,
  second: CafeReplyMemoryContext,
): boolean {
  return (
    first.scene.length === second.scene.length &&
    first.scene.every((line, index) => {
      const other = second.scene[index];
      return !!other && line.author === other.author && line.text === other.text;
    }) &&
    first.memories.length === second.memories.length &&
    first.memories.every((memory, index) => memory === second.memories[index])
  );
}

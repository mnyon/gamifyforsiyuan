import type { CafeVisit, CafeEntry } from './CafeJournal.js';
import { memoryFromEntry, type CafeMemoryEntry } from '../domain/CafeMemory.js';
import { cafeEmotionScore } from '../domain/CafeReaction.js';
import { extractKeywords } from '../domain/TextStatistics.js';

export function visitMemory(entry: CafeEntry, visitId: string, now: number, id: string) {
  const tags = extractKeywords(entry.text, [], 3);
  const emotion = cafeEmotionScore(entry.text);
  const importance =
    entry.kind === 'player'
      ? 0.5 + 0.2 * Math.min(1, emotion.score / 2) + (tags.length ? 0.1 : 0)
      : entry.kind === 'girl'
        ? 0.4
        : entry.kind === 'reaction'
          ? 0.3
          : 0.2;
  return memoryFromEntry(entry.event === 'opening-voice' ? { ...entry, kind: 'opening' } : entry, {
    id: id,
    visitId: visitId,
    now,
    tags,
    importance,
  });
}
// Only entries explicitly retained by the originating device can be replayed.
// Visibility in the workspace journal wins over a stale device-local cache.
export function restoreVisitMemories(
  visits: readonly CafeVisit[],
  local: readonly CafeMemoryEntry[],
) {
  const visible = new Set<string>();
  const recalled = new Map<string, number>();
  for (const v of visits)
    for (const e of v.entries) {
      visible.add(e.id);
      if (e.recalls)
        recalled.set(e.recalls, Math.max(recalled.get(e.recalls) ?? 0, e.memoryAt ?? v.startedAt));
    }
  const existing = new Set<string>();
  const result: CafeMemoryEntry[] = [];
  function append(memory: CafeMemoryEntry) {
    const key = memory.entryId;
    if (key) {
      if (!visible.has(key)) return;
      if (memory.kind !== 'remembered') {
        if (existing.has(key)) return;
        existing.add(key);
      }
      const last = recalled.get(key);
      if (last !== undefined && last > (memory.lastRecalledAt ?? 0))
        memory = { ...memory, lastRecalledAt: last };
    }
    result.push(memory);
  }
  for (const item of local) append(item);
  for (const v of visits)
    for (const e of v.entries) {
      if (e.memoryAt === undefined || existing.has(e.id)) continue;
      append(visitMemory(e, v.id, e.memoryAt, 'visit:' + e.id));
    }
  return result;
}

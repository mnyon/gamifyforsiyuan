import { forgetCafeMemory } from '../domain/CafeMemory.js';
import { forgetCafeEntries, type CafeJournalStore, type CafeVisit } from './CafeJournal.js';
import type { CafeMemoryStore, CafeReactionLogStore } from './CafeChatPorts.js';

export interface CafeJournalAdminDeps {
  journal: CafeJournalStore;
  memory: CafeMemoryStore;
  traces: CafeReactionLogStore;
}

/** Delete one sentence or one whole visit and cascade to derived memories and traces. */
export async function forgetCafeJournal(
  deps: CafeJournalAdminDeps,
  visitId: string,
  entryId?: string,
): Promise<readonly CafeVisit[]> {
  const before = deps.journal.read();
  let visits: readonly CafeVisit[] = before;
  await deps.journal.update((current) => {
    visits = forgetCafeEntries(current, visitId, entryId);
    return visits;
  });
  const remaining = new Set(visits.flatMap((visit) => visit.entries.map((entry) => entry.id)));
  const removed = new Set(
    before
      .flatMap((visit) => visit.entries.map((entry) => entry.id))
      .filter((id) => !remaining.has(id)),
  );
  if (removed.size) {
    await deps.memory.update((entries) => forgetCafeMemory(entries, removed));
    await deps.traces.remove(removed);
  }
  return visits;
}

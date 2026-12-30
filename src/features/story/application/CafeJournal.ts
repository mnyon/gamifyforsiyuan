export type CafeEntryKind = 'girl' | 'player' | 'action' | 'reaction';

export interface CafeEntry {
  id: string;
  kind: CafeEntryKind;
  text: string;
  event?: string;
  recalls?: string;
  expression?: string;
  memoryAt?: number;
}

export interface CafeVisit {
  id: string;
  startedAt: number;
  entries: readonly CafeEntry[];
}

export interface CafeJournalStore {
  read(): readonly CafeVisit[];
  update(change: (visits: readonly CafeVisit[]) => readonly CafeVisit[]): Promise<void>;
}

export const CAFE_STAY_CHOICE = 'cafe-greeting:stay';

export class CafeJournalVisit {
  constructor(
    private readonly store: CafeJournalStore,
    readonly id: string,
    private readonly startedAt: number,
    private readonly newEntryId: () => string,
  ) {}

  read(): readonly CafeVisit[] {
    return this.store.read();
  }

  entries(visits: readonly CafeVisit[]): readonly CafeEntry[] {
    return visits.find(({ id }) => id === this.id)?.entries ?? [];
  }

  async record(
    entries: readonly Omit<CafeEntry, 'id'>[],
    recall = false,
  ): Promise<readonly CafeVisit[]> {
    return this.update((visits) => {
      const current = this.entries(visits);
      const memory = recall ? cafeOpeningRecall(visits) : undefined;
      const recorded = [...entries, ...(memory ? [memory] : [])].map((entry) => ({
        ...entry,
        id: this.newEntryId(),
      }));
      const visit = { id: this.id, startedAt: this.startedAt, entries: [...current, ...recorded] };
      return current.length
        ? visits.map((item) => (item.id === visit.id ? visit : item))
        : [...visits, visit].sort((first, second) => first.startedAt - second.startedAt);
    });
  }

  async forget(visitId: string, entryId?: string): Promise<readonly CafeVisit[]> {
    return this.update((visits) => forgetCafeEntries(visits, visitId, entryId));
  }

  private async update(
    change: (visits: readonly CafeVisit[]) => readonly CafeVisit[],
  ): Promise<readonly CafeVisit[]> {
    let updated: readonly CafeVisit[] = [];
    await this.store.update((visits) => {
      updated = change(visits);
      return updated;
    });
    return updated;
  }
}

/** The opening can recall a specific choice from a previous visit. */
export function cafeOpeningRecall(visits: readonly CafeVisit[]): Omit<CafeEntry, 'id'> | undefined {
  const entries = visits.flatMap((visit) => visit.entries);
  if (entries.some((entry) => entry.recalls)) return undefined;
  const source = entries.reverse().find((entry) => entry.event === CAFE_STAY_CHOICE);
  return (
    source && {
      kind: 'girl',
      text: '我记得你说过，再坐一会儿。今天我也想见你。',
      recalls: source.id,
    }
  );
}

/** Remove the selected text and every recollection that depended on it. */
export function forgetCafeEntries(
  visits: readonly CafeVisit[],
  visitId: string,
  entryId?: string,
): readonly CafeVisit[] {
  const visit = visits.find(({ id }) => id === visitId);
  if (!visit) return visits;
  const removed = new Set(entryId ? [entryId] : visit.entries.map(({ id }) => id));
  return visits
    .map((item) => ({
      ...item,
      entries: item.entries.filter(
        (entry) => !removed.has(entry.id) && !(entry.recalls && removed.has(entry.recalls)),
      ),
    }))
    .filter((item) => item.entries.length > 0);
}

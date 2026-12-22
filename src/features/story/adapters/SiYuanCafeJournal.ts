import type { FileFetcher } from '../../../adapters/siyuan/JsonFileStore.js';
import { JsonFileStore } from '../../../adapters/siyuan/JsonFileStore.js';
import type { CafeEntry, CafeJournalStore, CafeVisit } from '../application/CafeJournal.js';
import { LocalCafeJournal } from './LocalCafeJournal.js';

interface CafeJournalDocument {
  version: 1;
  visits: readonly CafeVisit[];
  deletedEntryIds: readonly string[];
  deletedVisitIds: readonly string[];
}

function isCafeEntry(value: unknown): value is CafeEntry {
  return (
    !!value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'string' &&
    !!value.id &&
    'kind' in value &&
    (value.kind === 'girl' || value.kind === 'player' || value.kind === 'action') &&
    'text' in value &&
    typeof value.text === 'string' &&
    !!value.text &&
    (!('event' in value) || typeof value.event === 'string') &&
    (!('recalls' in value) || typeof value.recalls === 'string')
  );
}

function isCafeVisit(value: unknown): value is CafeVisit {
  return (
    !!value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'string' &&
    !!value.id &&
    'startedAt' in value &&
    typeof value.startedAt === 'number' &&
    Number.isFinite(value.startedAt) &&
    'entries' in value &&
    Array.isArray(value.entries) &&
    value.entries.every(isCafeEntry)
  );
}

function parseDocument(value: unknown): CafeJournalDocument {
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('visits' in value) ||
    !Array.isArray(value.visits) ||
    !value.visits.every(isCafeVisit) ||
    !('deletedEntryIds' in value) ||
    !Array.isArray(value.deletedEntryIds) ||
    !value.deletedEntryIds.every((id: unknown) => typeof id === 'string' && !!id) ||
    !('deletedVisitIds' in value) ||
    !Array.isArray(value.deletedVisitIds) ||
    !value.deletedVisitIds.every((id: unknown) => typeof id === 'string' && !!id)
  )
    throw new Error('咖啡屋来访记录格式不正确。');
  return {
    version: 1,
    visits: value.visits,
    deletedEntryIds: [...new Set(value.deletedEntryIds)],
    deletedVisitIds: [...new Set(value.deletedVisitIds)],
  };
}

function visibleVisits(document: CafeJournalDocument): readonly CafeVisit[] {
  const deletedEntries = new Set(document.deletedEntryIds);
  const deletedVisits = new Set(document.deletedVisitIds);
  return document.visits
    .filter(({ id }) => !deletedVisits.has(id))
    .map((visit) => ({
      ...visit,
      entries: visit.entries.filter(
        (entry) =>
          !deletedEntries.has(entry.id) && !(entry.recalls && deletedEntries.has(entry.recalls)),
      ),
    }))
    .filter(({ entries }) => entries.length > 0)
    .sort((first, second) => first.startedAt - second.startedAt);
}

/** Workspace cafe journal. Deletes keep IDs so synchronized old devices cannot restore them. */
export class SiYuanCafeJournal implements CafeJournalStore {
  private readonly file: JsonFileStore;
  private readonly local: LocalCafeJournal;
  private cache: readonly CafeVisit[];
  private deletedEntryIds = new Set<string>();
  private deletedVisitIds = new Set<string>();

  constructor(
    name: string,
    workspaceKey: string,
    storage: Pick<Storage, 'getItem' | 'setItem'>,
    locks: LockManager | undefined,
    fetcher?: FileFetcher,
  ) {
    this.file = new JsonFileStore(name, 'cafe-journal.json', fetcher);
    this.local = new LocalCafeJournal(workspaceKey, storage, locks);
    this.cache = this.local.read();
  }

  async initialize(): Promise<void> {
    const value = await this.file.read();
    if (value === null) {
      this.cache = this.local.read();
      await this.file.write(this.document());
      return;
    }
    const document = parseDocument(value);
    this.deletedEntryIds = new Set(document.deletedEntryIds);
    this.deletedVisitIds = new Set(document.deletedVisitIds);
    this.cache = visibleVisits(document);
  }

  hasLocalConflict(): boolean {
    const local = this.local.read();
    return local.length > 0 && JSON.stringify(local) !== JSON.stringify(this.cache);
  }

  async importLocalRecord(): Promise<void> {
    this.cache = this.local.read();
    await this.file.write(this.document());
  }

  read(): readonly CafeVisit[] {
    return this.cache;
  }

  async update(change: (visits: readonly CafeVisit[]) => readonly CafeVisit[]): Promise<void> {
    const value = await this.file.read();
    if (value !== null) {
      const document = parseDocument(value);
      this.deletedEntryIds = new Set(document.deletedEntryIds);
      this.deletedVisitIds = new Set(document.deletedVisitIds);
      this.cache = visibleVisits(document);
    }
    const current = this.cache;
    const next = change(current);
    if (next !== current) {
      this.recordRemovals(current, next);
      await this.file.write(this.document(next));
    }
    this.cache = next;
  }

  private recordRemovals(current: readonly CafeVisit[], next: readonly CafeVisit[]): void {
    const nextEntries = new Set(next.flatMap(({ entries }) => entries.map(({ id }) => id)));
    for (const { entries } of current)
      for (const { id } of entries) if (!nextEntries.has(id)) this.deletedEntryIds.add(id);

    const nextVisits = new Set(next.map(({ id }) => id));
    for (const { id } of current) if (!nextVisits.has(id)) this.deletedVisitIds.add(id);
  }

  private document(visits: readonly CafeVisit[] = this.cache): CafeJournalDocument {
    return {
      version: 1,
      visits,
      deletedEntryIds: [...this.deletedEntryIds],
      deletedVisitIds: [...this.deletedVisitIds],
    };
  }
}

import type { FileFetcher } from '../../../adapters/siyuan/JsonFileStore.js';
import { JsonFileStore } from '../../../adapters/siyuan/JsonFileStore.js';
import type { CafeJournalStore, CafeVisit } from '../application/CafeJournal.js';
import { isCafeVisit, LocalCafeJournal } from './LocalCafeJournal.js';

interface CafeJournalDocument {
  version: 1;
  visits: readonly CafeVisit[];
  deletedEntryIds: readonly string[];
  deletedVisitIds: readonly string[];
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
  private writes: Promise<void> = Promise.resolve();

  constructor(
    name: string,
    workspaceKey: string,
    storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks: LockManager | undefined,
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
    const local = visibleVisits(this.document(this.local.read()));
    const workspaceEntries = new Set(
      this.cache.flatMap(({ entries }) => entries.map(({ id }) => id)),
    );
    return local.some(({ entries }) => entries.some(({ id }) => !workspaceEntries.has(id)));
  }

  async importLocalRecord(): Promise<void> {
    await this.update(() => visibleVisits(this.document(this.local.read())));
  }

  read(): readonly CafeVisit[] {
    return this.cache;
  }

  update(change: (visits: readonly CafeVisit[]) => readonly CafeVisit[]): Promise<void> {
    const save = () => this.save(change);
    const write = this.locks ? this.locks.request(this.file.path, save) : this.writes.then(save);
    this.writes = write.catch(() => {});
    return write;
  }

  private async save(
    change: (visits: readonly CafeVisit[]) => readonly CafeVisit[],
  ): Promise<void> {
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
      const document = this.document(next);
      const visible = visibleVisits(document);
      await this.file.write({ ...document, visits: visible });
      this.cache = visible;
    }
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

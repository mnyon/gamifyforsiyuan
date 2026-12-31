import type { CafeEntry, CafeJournalStore, CafeVisit } from '../application/CafeJournal.js';

function isCafeEntry(value: unknown): value is CafeEntry {
  return (
    !!value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'string' &&
    !!value.id &&
    'kind' in value &&
    (value.kind === 'girl' ||
      value.kind === 'player' ||
      value.kind === 'action' ||
      value.kind === 'reaction') &&
    'text' in value &&
    typeof value.text === 'string' &&
    !!value.text &&
    (!('event' in value) || typeof value.event === 'string') &&
    (!('recalls' in value) || typeof value.recalls === 'string') &&
    (!('expression' in value) || typeof value.expression === 'string') &&
    (!('memoryAt' in value) ||
      (typeof value.memoryAt === 'number' &&
        Number.isSafeInteger(value.memoryAt) &&
        value.memoryAt >= 0))
  );
}

export function isCafeVisit(value: unknown): value is CafeVisit {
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

export class LocalCafeJournal implements CafeJournalStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':cafe-journal';
  }

  read(): readonly CafeVisit[] {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return [];
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== 'object' ||
      !('version' in value) ||
      value.version !== 1 ||
      !('visits' in value) ||
      !Array.isArray(value.visits) ||
      !value.visits.every(isCafeVisit)
    )
      throw new Error('咖啡屋来访记录格式不正确。');
    return value.visits;
  }

  async clear(): Promise<void> {
    const clear = () => this.storage.setItem(this.key, JSON.stringify({ version: 1, visits: [] }));
    if (this.locks) await this.locks.request(this.key, clear);
    else clear();
  }

  async update(change: (visits: readonly CafeVisit[]) => readonly CafeVisit[]): Promise<void> {
    const save = () => {
      const current = this.read();
      const visits = change(current);
      if (visits !== current)
        this.storage.setItem(this.key, JSON.stringify({ version: 1, visits }));
    };
    if (this.locks) await this.locks.request(this.key, save);
    else save();
  }
}

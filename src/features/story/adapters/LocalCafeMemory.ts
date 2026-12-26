import type { CafeMemoryStore } from '../application/CafeChatPorts.js';
import { isCafeMemoryEntry, type CafeMemoryEntry } from '../domain/CafeMemory.js';

export class LocalCafeMemory implements CafeMemoryStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':cafe-memory';
  }

  read(): readonly CafeMemoryEntry[] {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return [];
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== 'object' ||
      !('version' in value) ||
      value.version !== 1 ||
      !('entries' in value) ||
      !Array.isArray(value.entries) ||
      !value.entries.every(isCafeMemoryEntry)
    )
      throw new Error('咖啡屋记忆格式不正确。');
    return value.entries;
  }

  async update(
    change: (entries: readonly CafeMemoryEntry[]) => readonly CafeMemoryEntry[],
  ): Promise<void> {
    const save = () => {
      const current = this.read();
      const entries = change(current);
      if (entries !== current)
        this.storage.setItem(this.key, JSON.stringify({ version: 1, entries }));
    };
    if (this.locks) await this.locks.request(this.key, save);
    else save();
  }
}

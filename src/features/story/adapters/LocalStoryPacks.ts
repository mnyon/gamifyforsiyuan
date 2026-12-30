import { exact, parsePack, parseShelf, type PackRecord } from '../domain/StoryPack.js';

export class LocalStoryPacks {
  private key: string;
  constructor(
    scope: string,
    private storage?: Pick<Storage, 'getItem' | 'setItem'>,
  ) {
    this.key = scope + ':story-packs:v1';
  }
  private get store() {
    return this.storage ?? globalThis.localStorage;
  }
  raw() {
    return this.store.getItem(this.key);
  }
  previousEdition() {
    return this.store.getItem(this.key + ':original');
  }
  restorePrevious() {
    const raw = this.previousEdition();
    if (raw === null) throw new Error('没有旧版备份。');
    const prior = parseShelf(JSON.parse(raw));
    // Restore only missing works. Newer edits and the user's opt-out always win.
    const current = this.list();
    const names = new Set(current.map((item) => item.pack.name));
    this.save([
      ...current,
      ...prior
        .filter((item) => !names.has(item.pack.name))
        .map((item) => ({ ...item, enabled: false })),
    ]);
  }
  list(): PackRecord[] {
    const text = this.raw();
    if (text === null) return [];
    try {
      const value: unknown = JSON.parse(text);
      if (Array.isArray(value)) {
        const legacy = parseShelf(value);
        try {
          if (this.previousEdition() === null) this.store.setItem(this.key + ':original', text);
          if (this.raw() === text) this.save(legacy);
        } catch {
          /* A full store can still read and export the original. */
        }
        return legacy;
      }
      if (!exact(value, ['version', 'records']) || value.version !== 2) throw new Error();
      return parseShelf(value.records);
    } catch {
      throw new Error('本机内容库无法读取。原件仍可导出。');
    }
  }
  add(value: unknown) {
    const pack = parsePack(value);
    this.save([...this.list(), { enabled: false, pack }]);
  }
  change(name: string, enabled: boolean | null) {
    this.save(
      this.list().flatMap((item) =>
        item.pack.name !== name ? [item] : enabled === null ? [] : [{ ...item, enabled }],
      ),
    );
  }
  active() {
    try {
      return this.list()
        .filter((item) => item.enabled)
        .map((item) => item.pack);
    } catch {
      return [];
    }
  }
  private save(next: PackRecord[]) {
    const text = JSON.stringify({ version: 2, records: parseShelf(next) });
    try {
      const current = this.raw();
      if (current !== null && Array.isArray(JSON.parse(current)) && this.previousEdition() === null)
        this.store.setItem(this.key + ':original', current);
      this.store.setItem(this.key, text);
    } catch {
      throw new Error('本机空间不足或无法保存，原内容未覆盖。');
    }
  }
}

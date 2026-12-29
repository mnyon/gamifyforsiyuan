import { parsePack, parseShelf, type PackRecord } from '../domain/StoryPack.js';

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
  list(): PackRecord[] {
    const text = this.raw();
    if (text === null) return [];
    try {
      return parseShelf(JSON.parse(text));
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
    const text = JSON.stringify(parseShelf(next));
    try {
      this.store.setItem(this.key, text);
    } catch {
      throw new Error('本机空间不足或无法保存，原内容未覆盖。');
    }
  }
}

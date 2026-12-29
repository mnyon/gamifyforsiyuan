import { parsePresets, type Preset } from '../domain/Outfit.js';

/** Only names and equipment keys, isolated by workspace and account. */
export class LocalOutfits {
  constructor(
    private readonly scope: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> = globalThis.localStorage,
  ) {}
  private get key() {
    return this.scope + ':outfits:v1';
  }
  list() {
    const raw = this.storage.getItem(this.key);
    return raw === null ? [] : parsePresets(JSON.parse(raw));
  }
  save(preset: Preset) {
    const list = this.list();
    if (list.some((p) => p.name === preset.name && p.set === preset.set))
      throw new Error('搭配名称已存在，请换一个名称。');
    this.storage.setItem(this.key, JSON.stringify(parsePresets([...list, preset])));
  }
  remove(preset: Preset) {
    const list = this.list().filter((p) => p.name !== preset.name || p.set !== preset.set);
    this.storage.setItem(this.key, JSON.stringify(list));
  }
}

import { JsonFileStore } from '../../../../adapters/siyuan/JsonFileStore.js';
import type { CachedMapDocument, MapCacheStore } from '../../application/cache/MapCache.js';

/** Workspace-local map cache; corrupt or foreign cache files are ignored. */
export class SiYuanMapCacheStore implements MapCacheStore {
  private readonly file: JsonFileStore;

  constructor(name: string, fetcher: typeof fetch = fetch) {
    this.file = new JsonFileStore(name, 'world-map-cache.json', fetcher);
  }

  async read(): Promise<unknown> {
    return this.file.read();
  }

  async write(cached: CachedMapDocument): Promise<void> {
    await this.file.write(cached);
  }
}

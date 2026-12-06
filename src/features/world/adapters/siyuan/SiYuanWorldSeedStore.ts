import { JsonFileStore, type FileFetcher } from '../../../../adapters/siyuan/JsonFileStore.js';
import {
  parseWorldSeed,
  worldSeedDocument,
  type WorldSeedStore,
} from '../../application/world/WorldSeed.js';

/** Workspace-local world identity; survives note edits and map cache expiry. */
export class SiYuanWorldSeedStore implements WorldSeedStore {
  private readonly file: JsonFileStore;

  constructor(name: string, fetcher?: FileFetcher) {
    this.file = new JsonFileStore(name, 'world-seed.json', fetcher);
  }

  get path(): string {
    return this.file.path;
  }

  async read(): Promise<number | null> {
    const value = await this.file.read();
    return value === null ? null : (parseWorldSeed(value) ?? null);
  }

  async write(seed: number): Promise<void> {
    await this.file.write(worldSeedDocument(seed));
  }
}

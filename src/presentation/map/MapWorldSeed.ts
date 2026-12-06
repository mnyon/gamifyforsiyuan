import type { WorldSeedStore } from '../../features/world/application/world/WorldSeed.js';
import { mapDebug } from '../MapDebug.js';

export interface MapWorldSeedState {
  enabled: boolean;
  seed?: number;
}

function randomWorldSeed(): number {
  const crypto = globalThis.crypto;
  if (crypto?.getRandomValues) {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  }
  return Math.floor(Math.random() * 0x100000000) >>> 0 || 1;
}

/**
 * Keeps one terrain seed for the workspace. The seed is created on the first
 * generation and stored outside the map cache, so adding notes or references
 * only changes the semantic layer instead of reshaping the whole world.
 */
export class MapWorldSeed {
  private seedValue?: number;

  constructor(
    private readonly store?: WorldSeedStore,
    private readonly createSeed: () => number = randomWorldSeed,
  ) {}

  get seed(): number | undefined {
    return this.seedValue;
  }

  async loadOrCreate(): Promise<MapWorldSeedState> {
    if (!this.store) return { enabled: false };
    if (this.seedValue !== undefined) return { enabled: true, seed: this.seedValue };
    try {
      const stored = await this.store.read();
      if (stored !== null) {
        this.seedValue = stored;
        return { enabled: true, seed: stored };
      }
      const seed = this.createSeed() >>> 0;
      this.seedValue = seed;
      try {
        await this.store.write(seed);
      } catch (error) {
        mapDebug('world-seed-write-failed', {
          error: error instanceof Error ? error.name : 'unknown',
        });
        this.seedValue = undefined;
        return { enabled: false };
      }
      return { enabled: true, seed };
    } catch (error) {
      mapDebug('world-seed-read-failed', {
        error: error instanceof Error ? error.name : 'unknown',
      });
      return { enabled: false };
    }
  }
}

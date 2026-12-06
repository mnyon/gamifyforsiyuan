/** Persistent identity for one note-driven world. */
export const WORLD_SEED_VERSION = 1;

export interface WorldSeedDocument {
  version: 1;
  seed: number;
}

export interface WorldSeedStore {
  read(): Promise<number | null>;
  write(seed: number): Promise<void>;
}

export function parseWorldSeed(value: unknown): number | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (record.version !== WORLD_SEED_VERSION) return undefined;
  if (typeof record.seed !== 'number' || !Number.isSafeInteger(record.seed)) return undefined;
  if (record.seed < 0 || record.seed > 0xffffffff) return undefined;
  return record.seed;
}

export function worldSeedDocument(seed: number): WorldSeedDocument {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new Error('World seed must be an unsigned 32-bit integer');
  }
  return { version: WORLD_SEED_VERSION, seed };
}

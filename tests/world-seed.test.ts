import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileFetcher } from '../src/adapters/siyuan/JsonFileStore.js';
import type { WorldSeedStore } from '../src/features/world/application/world/WorldSeed.js';
import {
  parseWorldSeed,
  worldSeedDocument,
} from '../src/features/world/application/world/WorldSeed.js';
import { SiYuanWorldSeedStore } from '../src/features/world/adapters/siyuan/SiYuanWorldSeedStore.js';
import { MapWorldSeed } from '../src/presentation/map/MapWorldSeed.js';

test('world seed documents accept only unsigned 32-bit integers', () => {
  assert.equal(parseWorldSeed({ version: 1, seed: 0 }), 0);
  assert.equal(parseWorldSeed({ version: 1, seed: 0xffffffff }), 0xffffffff);
  assert.equal(parseWorldSeed({ version: 2, seed: 1 }), undefined);
  assert.equal(parseWorldSeed({ version: 1, seed: -1 }), undefined);
  assert.equal(parseWorldSeed({ version: 1, seed: 1.5 }), undefined);
  assert.equal(parseWorldSeed({ version: 1, seed: 0x100000000 }), undefined);
  assert.throws(() => worldSeedDocument(-1), /unsigned 32-bit/);
});

test('world seed store round-trips through workspace storage', async () => {
  let stored: unknown = null;
  const fetcher: FileFetcher = async (path, options) => {
    if (path.endsWith('getFile')) {
      return { ok: true, status: stored === null ? 202 : 200, json: async () => stored };
    }
    const file = (options.body as FormData).get('file') as Blob;
    stored = JSON.parse(await file.text());
    return { ok: true, status: 200, json: async () => ({ code: 0 }) };
  };
  const store = new SiYuanWorldSeedStore('gamify-for-siyuan', fetcher);

  assert.equal(await store.read(), null);
  await store.write(0x12345678);
  assert.equal(await store.read(), 0x12345678);
  assert.equal(store.path, '/data/storage/petal/gamify-for-siyuan/world-seed.json');
});

test('map world seed is created once and reused as notes change', async () => {
  let stored: number | null = null;
  const store: WorldSeedStore = {
    async read() {
      return stored;
    },
    async write(seed) {
      stored = seed;
    },
  };

  const first = new MapWorldSeed(store, () => 1234);
  assert.deepEqual(await first.loadOrCreate(), { enabled: true, seed: 1234 });
  assert.equal(first.seed, 1234);

  const later = new MapWorldSeed(store, () => 9999);
  assert.deepEqual(await later.loadOrCreate(), { enabled: true, seed: 1234 });
  assert.equal(later.seed, 1234);
});

test('map world seed falls back to legacy behavior when storage is unavailable', async () => {
  const store: WorldSeedStore = {
    async read() {
      throw new Error('offline');
    },
    async write() {},
  };
  assert.deepEqual(await new MapWorldSeed(store, () => 5).loadOrCreate(), { enabled: false });
});

test('map world seed falls back when persistence fails', async () => {
  let reads = 0;
  const store: WorldSeedStore = {
    async read() {
      reads++;
      return null;
    },
    async write() {
      throw new Error('read-only workspace');
    },
  };
  const world = new MapWorldSeed(store, () => 77);
  assert.deepEqual(await world.loadOrCreate(), { enabled: false });
  assert.deepEqual(await world.loadOrCreate(), { enabled: false });
  assert.equal(reads, 2);
});

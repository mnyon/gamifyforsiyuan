import test from 'node:test';
import assert from 'node:assert/strict';
import { stubFetch } from './support.js';
import {
  CoinSkinPreferences,
  selectCoinSkin,
  type CoinSkinSnapshot,
} from '../src/presentation/coin-skins/CoinSkinPreferences.js';

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

function sharedFile() {
  let saved: unknown = null;
  return {
    fetch: stubFetch(async (_url, options) => {
      if (options.body instanceof FormData) {
        saved = JSON.parse(await (options.body.get('file') as File).text());
        return { ok: true, json: async () => ({ code: 0 }) };
      }
      return saved === null ? { status: 202 } : { ok: true, status: 200, json: async () => saved };
    }),
    value: () => saved,
  };
}

test('a newer shared appearance replaces an older local choice', () => {
  const local: CoinSkinSnapshot = { preference: { id: 'gold', options: {} }, updatedAt: 10 };
  const shared: CoinSkinSnapshot = {
    preference: { id: 'pixel', options: { size: '3', palette: 'violet' } },
    updatedAt: 20,
  };
  assert.deepEqual(selectCoinSkin(local, shared), { snapshot: shared, syncShared: false });
});

test('a newer local appearance is selected and repaired into the workspace file', () => {
  const local: CoinSkinSnapshot = {
    preference: { id: 'pixel', options: { size: '1', palette: 'cyan' } },
    updatedAt: 30,
  };
  const shared: CoinSkinSnapshot = { preference: { id: 'gold', options: {} }, updatedAt: 20 };
  assert.deepEqual(selectCoinSkin(local, shared), { snapshot: local, syncShared: true });
  assert.deepEqual(selectCoinSkin(local, null), { snapshot: local, syncShared: true });
  assert.equal(selectCoinSkin(null, null), null);
});

test('coin appearance saves to the workspace file and restores on another device', async () => {
  const file = sharedFile();
  const firstStorage = storage();
  const first = new CoinSkinPreferences(
    'gamify-for-siyuan',
    'workspace-a',
    firstStorage,
    file.fetch,
  );
  const preference = { id: 'pixel', options: { size: '3', palette: 'violet' } };
  const result = await first.save(preference);
  assert.equal(result.local, true);
  assert.equal(result.shared, true);
  assert.equal(first.path, '/data/storage/petal/gamify-for-siyuan/appearance.json');
  assert.deepEqual([...firstStorage.values.keys()], ['workspace-a:coinSkin']);
  assert.deepEqual(result.snapshot.preference, preference);
  assert.deepEqual(first.readLocal(), result.snapshot);

  const second = new CoinSkinPreferences('gamify-for-siyuan', 'workspace-a', storage(), file.fetch);
  assert.equal(second.readLocal(), null);
  assert.deepEqual((await second.readShared())?.preference, preference);
});

test('legacy unscoped appearance remains readable and is selected for shared migration', () => {
  const preferences = new CoinSkinPreferences(
    'gamify-for-siyuan',
    'workspace-a',
    storage({
      'gamify-for-siyuan:coinSkin': JSON.stringify({ id: 'ice', options: { size: '28' } }),
    }),
  );
  const local = preferences.readLocal();
  assert.deepEqual(local, {
    preference: { id: 'ice', options: { size: '28' } },
    updatedAt: 0,
  });
  assert.deepEqual(selectCoinSkin(local, null), { snapshot: local, syncShared: true });
});

test('a failed workspace write keeps the new appearance in the local cache', async () => {
  const local = storage();
  const preferences = new CoinSkinPreferences(
    'gamify-for-siyuan',
    'workspace-a',
    local,
    stubFetch(async () => {
      throw new Error('offline');
    }),
  );
  const preference = { id: 'ice', options: { size: '24' } };
  const result = await preferences.save(preference);
  assert.equal(result.local, true);
  assert.equal(result.shared, false);
  assert.deepEqual(preferences.readLocal()?.preference, preference);
});

test('invalid shared appearance is rejected instead of silently replacing the saved skin', async () => {
  const preferences = new CoinSkinPreferences(
    'gamify-for-siyuan',
    'workspace-a',
    storage(),
    stubFetch(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ version: 1, coinSkin: null }),
    })),
  );
  await assert.rejects(preferences.readShared(), /金币外观配置格式不正确/);
});

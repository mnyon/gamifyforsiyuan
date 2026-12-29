import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePack } from '../src/features/story/domain/StoryPack.js';
import { LocalStoryPacks } from '../src/features/story/adapters/LocalStoryPacks.js';
const beat = { theme: 'threads', action: '她卷起地图。', words: '我们在桥上碰头。' };
const pack = { kind: 'vast-soul', version: 1, name: '风声', beats: [beat] };
test('only versioned declarative text is accepted; invalid packs are rejected as a unit', () => {
  assert.deepEqual(parsePack(pack), pack);
  for (const invalid of [
    null,
    { ...pack, version: 2 },
    { ...pack, script: 'bad' },
    { ...pack, beats: [] },
    { ...pack, beats: [beat, { ...beat, theme: 'constructor' }] },
    { ...pack, beats: [{ ...beat, words: ' ' }] },
  ])
    assert.throws(() => parsePack(invalid));
});
test('packs require opt-in, persist across reloads and remain scoped and recoverable', () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => map.set(k, v),
  };
  const store = new LocalStoryPacks('first', storage);
  store.add(pack);
  assert.deepEqual(store.active(), []);
  assert.throws(() => store.add(pack));
  store.change(pack.name, true);
  assert.deepEqual(new LocalStoryPacks('first', storage).active(), [pack]);
  assert.deepEqual(new LocalStoryPacks('second', storage).active(), []);
  store.change(pack.name, false);
  assert.deepEqual(store.active(), []);
  store.change(pack.name, null);
  assert.deepEqual(store.list(), []);
  map.set([...map.keys()][0], 'bad');
  assert.throws(() => store.add(pack));
  assert.deepEqual(store.active(), []);
  assert.equal(store.raw(), 'bad');
});

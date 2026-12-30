import test from 'node:test';
import assert from 'node:assert/strict';
import { cafeStudy, cafePoses } from '../src/features/story/application/characters/CafePoses.js';
import { validatePixelCharacter } from '../src/features/story/domain/PixelCharacter.js';
import { compilePixelPortrait } from '../src/features/story/domain/PixelArtwork.js';
import { restoreVisitMemories } from '../src/features/story/application/VisitMemories.js';
import { isCafeVisit } from '../src/features/story/adapters/LocalCafeJournal.js';
import { LocalStoryPacks } from '../src/features/story/adapters/LocalStoryPacks.js';
import { deriveWorldEvents } from '../src/features/world/application/history/WorldEvents.js';
import { decideCafeMoment, hours } from '../src/features/story/application/CafeDirector.js';
import { defaultCafePreferences } from '../src/features/story/application/CafeChatPorts.js';
import { openingWords } from '../src/features/story/domain/CafeVoice.js';

test('five seasonal studies fit the original canvas, preserving eyes and swapping full gesture frames', () => {
  assert.equal(cafePoses.length, 5);
  for (const pose of cafePoses) {
    const pins = new Set<string>();
    for (const month of [0, 3, 6, 9]) {
      const study = cafeStudy(pose, month);
      validatePixelCharacter(study);
      assert.ok(Object.keys(study.palette).length <= 64);
      pins.add(study.parts.pin.join(''));
      const art = compilePixelPortrait(study, pose, 'quiet');
      assert.equal(art.layers.find((l) => l.slot === 'face')?.blinkPart, 'face-blink');
      assert.notDeepEqual(study.parts.motion, study.parts.gesture);
      assert.equal(art.width, 192);
      assert.equal(art.height, 208);
    }
    assert.equal(pins.size, 4);
  }
});
test('the first window line follows local weather', () => {
  const first = (weather: string) => openingWords({ moment: 'first-visit', weather, now: 1 })!;
  assert.match(first('snow'), /雪/);
  assert.doesNotMatch(first('clear'), /雨/);
  assert.match(first('rain'), /雨/);
});
test('a second device recovers opted-in memories and recall times without reviving deleted entries', () => {
  const first = {
    id: 'a',
    startedAt: 1,
    entries: [
      { id: 'one', kind: 'player' as const, text: '那座桥', memoryAt: 1 },
      { id: 'off', kind: 'girl' as const, text: '关闭期间' },
    ],
  };
  const second = {
    id: 'b',
    startedAt: 8,
    entries: [{ id: 'two', kind: 'girl' as const, text: '旧事', recalls: 'one', memoryAt: 9 }],
  };
  const visits = [first, second];
  assert.ok(isCafeVisit(first));
  assert.ok(!isCafeVisit({ ...first, entries: [{ ...first.entries[0], memoryAt: -1 }] }));
  const restored = restoreVisitMemories(JSON.parse(JSON.stringify(visits)), []);
  assert.equal(restored.length, 2);
  assert.equal(restored[0].lastRecalledAt, 9);
  assert.deepEqual(restoreVisitMemories(visits, restored), restored);
  assert.deepEqual(restoreVisitMemories([], restored), []);
});
test('the same observed bridge survives an unrelated drawing for seven days without inventing another event', () => {
  const a = {
    at: hours,
    notebooks: 2,
    pages: 10,
    links: 10,
    bridges: 0,
    oldest: null,
    newest: null,
  };
  const b = { ...a, at: hours * 2, bridges: 1 };
  const c = { ...b, at: hours * 3, links: 11 };
  const changes = deriveWorldEvents(a, b);
  assert.equal(changes[0].fromAt, a.at);
  assert.deepEqual(deriveWorldEvents(a, b), changes);
  assert.deepEqual(deriveWorldEvents(b, c), []);
  assert.deepEqual(deriveWorldEvents(a, { ...b, notebooks: 3 }), []);
  const samples = [a, { ...b, changes }, c];
  const visits = [
    { id: 'a', startedAt: 1, entries: [{ id: '1', kind: 'action' as const, text: '初见' }] },
  ];
  assert.equal(
    decideCafeMoment(visits, samples, hours * 12, defaultCafePreferences)?.observedAt,
    b.at,
  );
  assert.equal(decideCafeMoment(visits, samples, hours * 190, defaultCafePreferences), undefined);
});
test('library upgrades preserve enabled works, restore missing ones disabled and protect the original on quota failure', () => {
  const pack = {
    kind: 'vast-soul',
    version: 1,
    name: '桥',
    beats: [{ theme: 'threads', action: '在窗前。', words: '灯。' }],
  };
  const raw = JSON.stringify([{ enabled: true, pack }]);
  const key = 'a:story-packs:v1';
  const files = new Map([[key, raw]]);
  let full = true;
  const store = new LocalStoryPacks('a', {
    getItem: (k) => files.get(k) ?? null,
    setItem: (k, v) => {
      if (full) throw Error();
      files.set(k, v);
    },
  });
  assert.deepEqual(store.active(), [pack]);
  assert.equal(store.raw(), raw);
  full = false;
  assert.deepEqual(store.active(), [pack]);
  assert.equal(store.previousEdition(), raw);
  assert.equal(JSON.parse(store.raw()!).version, 2);
  store.change(pack.name, null);
  store.restorePrevious();
  assert.equal(store.list().length, 1);
  assert.deepEqual(store.active(), []);
  files.set(key, '{"version":42}');
  assert.throws(() => store.restorePrevious());
  assert.equal(store.raw(), '{"version":42}');
});

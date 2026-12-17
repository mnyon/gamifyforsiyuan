import test from 'node:test';
import assert from 'node:assert/strict';
import { toWorldMapCommand } from '../src/features/world/application/NoteAtlasMapper.js';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.js';
import { WorldMapGeneration } from '../src/features/world/worker/WorldMapGeneration.js';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.js';
import {
  MapCache,
  mapCacheKey,
  mapFingerprintCacheKey,
} from '../src/features/world/application/cache/MapCache.js';
import { mapErrorKind, mapErrorMessage } from '../src/presentation/MapError.js';
import { filterAtlas } from '../src/presentation/MapFilter.js';
import {
  createWorldSnapshot,
  parseWorldSnapshot,
} from '../src/features/world/application/snapshot/WorldSnapshot.js';

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');

const atlas = (): NoteAtlas => ({
  notebooks: [
    { id: id(1), name: 'Alpha' },
    { id: id(2), name: 'Beta' },
  ],
  pages: [
    {
      id: id(10),
      notebookId: id(1),
      title: 'Harbor',
      characters: 500,
      bodyBlocks: 10,
      tags: ['port'],
      updated: '20260101000000',
    },
    {
      id: id(11),
      notebookId: id(2),
      title: 'Library',
      characters: 300,
      bodyBlocks: 8,
      tags: ['library'],
      updated: '20260201000000',
    },
    {
      id: id(12),
      notebookId: id(1),
      title: 'Farm',
      characters: 200,
      bodyBlocks: 4,
      tags: ['farm'],
      updated: '20260301000000',
    },
  ],
  references: [],
  referenceCount: 0,
});

test('async generation matches sync output and reports progress', async () => {
  const command = {
    ...toWorldMapCommand(atlas(), { width: 320, height: 200 }),
    resolution: 0.3,
  };
  const generator = createWorldMapGenerator();
  const sync = generator.generate(command);
  const messages: string[] = [];
  const async = await generator.generateAsync(command, {
    onProgress: (message) => messages.push(message),
  });

  assert.equal(async.svg, sync.svg);
  assert.equal(messages[0], '准备生成地图…');
  assert.ok(messages.some((message) => message.startsWith('[voronoi]')));
});

test('async generation rejects before work when already aborted', async () => {
  const command = {
    ...toWorldMapCommand(atlas(), { width: 320, height: 200 }),
    resolution: 0.3,
  };
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    createWorldMapGenerator().generateAsync(command, { signal: controller.signal }),
    (error: Error) => error.name === 'AbortError',
  );
});

test('map generation produces a drawing when workers are unavailable', async () => {
  const generation = new WorldMapGeneration(createWorldMapGenerator());
  const command = {
    ...toWorldMapCommand(atlas(), { width: 320, height: 200 }),
    resolution: 0.3,
  };
  const result = await generation.generate(command);
  assert.match(result.svg, /<svg\b/);
});

test('map generation still produces a drawing when the worker fails', async () => {
  const generation = new WorldMapGeneration(createWorldMapGenerator(), {
    generate: async () => {
      throw new Error('地图 Worker 执行失败');
    },
    terminate: () => {},
  });
  const command = {
    ...toWorldMapCommand(atlas(), { width: 320, height: 200 }),
    resolution: 0.3,
  };
  const result = await generation.generate(command);
  assert.match(result.svg, /<svg\b/);
});

test('cancelling during a worker failure does not start main-thread generation', async () => {
  const controller = new AbortController();
  const generation = new WorldMapGeneration(
    {
      generateAsync: async () => {
        throw new Error('Generation was dispatched to the main thread');
      },
    },
    {
      generate: async () => {
        controller.abort();
        throw new Error('地图 Worker 执行失败');
      },
      terminate: () => {},
    },
  );
  const command = toWorldMapCommand(atlas(), { width: 320, height: 200 });
  await assert.rejects(generation.generate(command, { signal: controller.signal }), {
    name: 'AbortError',
  });
});

test('cache key tracks note content and options', () => {
  const base = atlas();
  const key = mapCacheKey(base, { width: 640, height: 400 });
  assert.equal(key, mapCacheKey(atlas(), { width: 640, height: 400 }));
  assert.notEqual(key, mapCacheKey(base, { width: 480, height: 300 }));
  assert.notEqual(key, mapCacheKey(base, { width: 640, height: 400, mode: 'semantic' }));
  assert.notEqual(
    key,
    mapCacheKey(base, { width: 640, height: 400, layoutDigest: 'semantic:abc' }),
  );
  assert.notEqual(key, mapCacheKey({ ...base, referenceCount: 1 }, { width: 640, height: 400 }));
  assert.notEqual(
    key,
    mapCacheKey(
      {
        ...base,
        regionReferences: [{ sourceNotebookId: id(1), targetNotebookId: id(2), count: 1 }],
      },
      { width: 640, height: 400 },
    ),
  );
  assert.notEqual(
    key,
    mapCacheKey(
      {
        ...base,
        pages: base.pages.map((page) =>
          page.id === id(10) ? { ...page, title: 'Harbor Renamed' } : page,
        ),
      },
      { width: 640, height: 400 },
    ),
  );
  assert.notEqual(
    key,
    mapCacheKey(
      {
        ...base,
        pages: base.pages.map((page) =>
          page.id === id(10) ? { ...page, updated: '20270101000000' } : page,
        ),
      },
      { width: 640, height: 400 },
    ),
  );
});

test('fast cache key tracks the atlas fingerprint and canvas options', () => {
  const key = mapFingerprintCacheKey('abc123', { width: 640, height: 400 });
  assert.equal(key, mapFingerprintCacheKey('abc123', { width: 640, height: 400 }));
  assert.notEqual(key, mapFingerprintCacheKey('abc124', { width: 640, height: 400 }));
  assert.notEqual(key, mapFingerprintCacheKey('abc123', { width: 1280, height: 800 }));
  assert.notEqual(key, mapFingerprintCacheKey('abc123', { width: 640, height: 400, seed: 7 }));
  assert.notEqual(
    key,
    mapFingerprintCacheKey('abc123', {
      width: 640,
      height: 400,
      mode: 'semantic',
      layoutDigest: 'semantic:abc',
    }),
  );
});

test('in-memory map cache honours keys and ttl', () => {
  const cache = new MapCache(1000);
  cache.set('a', '<svg/>', { draw: 10 }, 1000);
  assert.deepEqual(cache.get('a', 1500), {
    key: 'a',
    storedAt: 1000,
    svg: '<svg/>',
    timings: { draw: 10 },
    command: undefined,
  });
  assert.equal(cache.get('b', 1500), undefined);
  assert.equal(cache.get('a', 2001), undefined);
  cache.set('a', '<svg/>', { draw: 10 }, 3000);
  cache.clear();
  assert.equal(cache.get('a', 3000), undefined);
});

test('persistent cache round-trips and rejects unsafe svg', async () => {
  let stored: unknown = null;
  const store = {
    async read() {
      return stored;
    },
    async write(document: unknown) {
      stored = document;
    },
  };
  const cache = new MapCache(1000, store);
  const command = toWorldMapCommand(atlas(), { width: 640, height: 400 });
  await cache.save('key', '<svg></svg>', { draw: 5 }, 1000, command);

  const restored = new MapCache(1000, store);
  const loaded = await restored.load('key', 1500);
  assert.deepEqual(loaded?.svg, '<svg></svg>');
  assert.deepEqual(loaded?.timings, { draw: 5 });
  assert.deepEqual(loaded?.command, command);
  assert.deepEqual(
    await new MapCache(1000, {
      async read() {
        return {
          version: 1,
          key: 'key',
          storedAt: 1000,
          svg: '<svg></svg>',
          timings: { draw: 5 },
        };
      },
      async write() {},
    }).load('key', 1500),
    {
      key: 'key',
      storedAt: 1000,
      svg: '<svg></svg>',
      timings: { draw: 5 },
      command: undefined,
    },
  );

  stored = {
    version: 1,
    key: 'key',
    storedAt: 1000,
    svg: '<svg><script>alert(1)</script></svg>',
    timings: { draw: 5 },
  };
  assert.equal(await new MapCache(1000, store).load('key', 1500), undefined);
});

test('latest cache is loadable without a fingerprint key', async () => {
  let stored: unknown = null;
  const store = {
    async read() {
      return stored;
    },
    async write(document: unknown) {
      stored = document;
    },
  };
  const cache = new MapCache(1000, store);
  const fingerprint = {
    pageCount: 12,
    referenceCount: 3,
    notebookDigest: 'nb111111',
    structuralDigest: 'st111111',
    contentDigest: 'ct111111',
    minId: id(1),
    maxId: id(12),
    tagEntries: 2,
    assetEntries: 1,
    updatedTotal: '120',
    updatedMin: '20260101000000',
    updatedMax: '20260201000000',
    titleChars: 100,
    pathChars: 200,
  };
  await cache.save(
    'fresh',
    '<svg></svg>',
    { draw: 7 },
    1000,
    undefined,
    undefined,
    12,
    3,
    fingerprint,
  );

  const restarted = new MapCache(1000, store);
  const latest = await restarted.loadLatest(1500);
  assert.deepEqual(latest, {
    key: 'fresh',
    storedAt: 1000,
    svg: '<svg></svg>',
    timings: { draw: 7 },
    command: undefined,
    pages: 12,
    references: 3,
    fingerprint,
  });
  assert.equal(await restarted.loadLatest(2001), undefined);
});

test('classifies map errors and offline state', () => {
  assert.equal(
    mapErrorMessage(new Error('x'), { phase: 'collect', online: false }),
    '当前处于离线状态，无法读取思源数据。',
  );
  assert.equal(
    mapErrorMessage(new Error('Failed to fetch'), { phase: 'collect', online: true }),
    '无法连接思源接口，请确认思源正在运行。',
  );
  assert.match(
    mapErrorMessage(new Error('SiYuan HTTP 500'), { phase: 'collect', online: true }),
    /思源接口暂时不可用/,
  );
  assert.equal(
    mapErrorMessage(new Error('boom'), { phase: 'collect', online: true }),
    '笔记采集失败：boom',
  );
  assert.equal(
    mapErrorMessage(new Error('boom'), { phase: 'generate', online: true }),
    '地图生成失败：boom',
  );
  const aborted = new Error('x');
  aborted.name = 'AbortError';
  assert.equal(mapErrorMessage(aborted, { phase: 'generate', online: true }), '已取消');
  assert.equal(mapErrorKind(new Error('signal timed out')), 'timeout');
  assert.equal(mapErrorKind(new Error('SiYuan HTTP 500')), 'http');
  assert.equal(mapErrorKind(new Error('JSON 格式不正确')), 'schema');
});

test('filters atlas pages, tags and references without re-collecting', () => {
  const base: NoteAtlas = {
    notebooks: [
      { id: id(1), name: 'Alpha' },
      { id: id(2), name: 'Beta' },
    ],
    pages: [
      { id: id(10), notebookId: id(1), title: 'A1', characters: 10, tags: ['x'] },
      { id: id(11), notebookId: id(1), title: 'A2', characters: 10, tags: ['y'] },
      { id: id(12), notebookId: id(2), title: 'B1', characters: 10, tags: ['x'] },
    ],
    references: [
      { sourceId: id(10), targetId: id(11), count: 2 },
      { sourceId: id(10), targetId: id(12), count: 1 },
      { sourceId: id(12), targetId: id(11), count: 1 },
    ],
    referenceCount: 3,
    regionReferences: [{ sourceNotebookId: id(1), targetNotebookId: id(2), count: 1 }],
  };

  const alpha = filterAtlas(base, new Set([id(1)]), new Set());
  assert.deepEqual(
    alpha.pages.map((page) => page.id),
    [id(10), id(11)],
  );
  assert.deepEqual(alpha.references, [{ sourceId: id(10), targetId: id(11), count: 2 }]);
  assert.equal(alpha.referenceCount, 1);
  assert.deepEqual(
    alpha.notebooks.map((notebook) => notebook.id),
    [id(1)],
  );
  assert.deepEqual(alpha.regionReferences, []);

  const tagged = filterAtlas(base, new Set([id(1), id(2)]), new Set(['x']));
  assert.deepEqual(
    tagged.pages.map((page) => page.id),
    [id(10), id(12)],
  );
  assert.deepEqual(tagged.references, [{ sourceId: id(10), targetId: id(12), count: 1 }]);
  assert.equal(tagged.referenceCount, 1);
  assert.deepEqual(tagged.regionReferences, [
    { sourceNotebookId: id(1), targetNotebookId: id(2), count: 1 },
  ]);

  const empty = filterAtlas(base, new Set(), new Set());
  assert.equal(empty.pages.length, 0);
  assert.equal(empty.references.length, 0);
});

test('world snapshot keeps seed, semantics and options and rejects invalid versions', () => {
  const command = toWorldMapCommand(atlas(), { width: 320, height: 200 });
  const snapshot = createWorldSnapshot(command, new Date('2026-12-05T00:00:00.000Z'));
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.savedAt, '2026-12-05T00:00:00.000Z');
  assert.deepEqual(parseWorldSnapshot(snapshot)?.command, command);

  const layout = {
    version: 1 as const,
    graphDigest: 'abc12345',
    continents: [],
    regions: [],
    settlements: [],
  };
  const terrainConstraints = { version: 1 as const, regions: [], settlements: [] };
  assert.deepEqual(
    parseWorldSnapshot({
      ...snapshot,
      command: { ...command, layout, terrainConstraints },
    })?.command.layout,
    layout,
  );
  assert.equal(
    parseWorldSnapshot({
      ...snapshot,
      command: { ...command, layout: { ...layout, version: 2 } },
    }),
    null,
  );
  assert.equal(
    parseWorldSnapshot({
      ...snapshot,
      command: {
        ...command,
        terrainConstraints: {
          version: 1,
          regions: [{ regionId: 'r', x: 2, y: 0, radius: 0, landBias: 1, elevationBias: 0 }],
          settlements: [],
        },
      },
    }),
    null,
  );

  assert.equal(parseWorldSnapshot({ ...snapshot, version: 2 }), null);
  assert.equal(parseWorldSnapshot({ ...snapshot, command: null }), null);
  assert.equal(
    parseWorldSnapshot({
      ...snapshot,
      command: { ...command, semantics: { ...command.semantics!, version: 2 } },
    }),
    null,
  );
});

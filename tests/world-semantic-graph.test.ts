import test from 'node:test';
import assert from 'node:assert/strict';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.js';
import type { FileFetcher } from '../src/adapters/siyuan/JsonFileStore.js';
import {
  buildSemanticWorldGraph,
  parseSemanticTopology,
  parseSemanticLayout,
  UpdateSemanticLayoutUseCase,
  type SemanticLayout,
  type SemanticTopologyConfig,
} from '../src/features/world/index.js';
import { SiYuanWorldTopologyStore } from '../src/features/world/adapters/siyuan/SiYuanWorldTopologyStore.js';
import { SiYuanWorldLayoutStore } from '../src/features/world/adapters/siyuan/SiYuanWorldLayoutStore.js';
import { ComputeSemanticLayoutUseCase } from '../src/features/world/application/semantics/layout/ComputeSemanticLayout.js';
import { DeterministicSemanticLayoutPlanner } from '../src/features/world/adapters/layout/DeterministicSemanticLayoutPlanner.js';

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');

function atlas(): NoteAtlas {
  return {
    notebooks: [
      { id: id(1), name: 'Work' },
      { id: id(2), name: 'Projects' },
      { id: id(3), name: 'Diary' },
    ],
    pages: [
      {
        id: id(10),
        notebookId: id(1),
        title: 'Harbor',
        characters: 1000,
        bodyBlocks: 10,
        tags: ['port'],
        updated: '20260101000000',
      },
      {
        id: id(11),
        notebookId: id(1),
        title: 'Archive',
        characters: 800,
        bodyBlocks: 8,
        tags: ['library'],
        parentPageId: id(10),
        updated: '20260201000000',
      },
      {
        id: id(12),
        notebookId: id(2),
        title: 'Market',
        characters: 900,
        bodyBlocks: 9,
        tags: ['market'],
        updated: '20260301000000',
      },
      {
        id: id(13),
        notebookId: id(2),
        title: 'Farm',
        characters: 700,
        bodyBlocks: 7,
        tags: ['farm'],
        updated: '20260401000000',
      },
      {
        id: id(14),
        notebookId: id(3),
        title: 'Quiet Day',
        characters: 300,
        bodyBlocks: 3,
        tags: [],
        updated: '20260501000000',
      },
    ],
    references: [
      { sourceId: id(10), targetId: id(12), count: 6, directCount: 2 },
      { sourceId: id(12), targetId: id(10), count: 3, directCount: 1 },
      { sourceId: id(11), targetId: id(13), count: 2 },
    ],
    referenceCount: 3,
  };
}

test('strong notebook references aggregate into one continent while isolated notebooks become islands', () => {
  const graph = buildSemanticWorldGraph(atlas());

  assert.equal(graph.continents.length, 2);
  const work = graph.continents.find((continent) => continent.regionIds.includes(id(1)));
  const diary = graph.continents.find((continent) => continent.regionIds.includes(id(3)));
  assert.deepEqual(work?.regionIds, [id(1), id(2)]);
  assert.deepEqual(diary?.regionIds, [id(3)]);
  assert.equal(work?.source, 'auto');
  assert.equal(diary?.source, 'auto');
  assert.equal(work?.name, 'Work大陆');
  assert.equal(diary?.name, 'Diary岛');
  assert.ok(graph.regions.every((region) => region.continentId));
  assert.ok(graph.settlements.every((settlement) => settlement.continentId));
});

test('manual topology overrides automatic aggregation and can isolate a notebook', () => {
  const topology: SemanticTopologyConfig = {
    version: 1,
    continents: [
      { id: 'work', name: '工作大陆', regionIds: [id(1), id(2)] },
      { id: 'diary', name: '日记岛', regionIds: [id(3)] },
    ],
  };
  const graph = buildSemanticWorldGraph(atlas(), { topology });

  assert.deepEqual(
    graph.continents.map((continent) => [continent.id, continent.name, continent.source]),
    [
      ['diary', '日记岛', 'manual'],
      ['work', '工作大陆', 'manual'],
    ],
  );
  assert.deepEqual(
    graph.regions.map((region) => [region.id, region.continentId]),
    [
      [id(1), 'work'],
      [id(2), 'work'],
      [id(3), 'diary'],
    ],
  );
});

test('summary region references drive continents without materialised page edges', () => {
  const base = atlas();
  const graph = buildSemanticWorldGraph({
    ...base,
    references: [],
    regionReferences: [{ sourceNotebookId: id(1), targetNotebookId: id(2), count: 9 }],
  });

  assert.equal(
    graph.continents.some(
      (continent) => continent.regionIds.length === 2 && continent.regionIds.includes(id(1)),
    ),
    true,
  );
});

test('semantic graph carries hierarchy and reference edges with a stable digest', () => {
  const graph = buildSemanticWorldGraph(atlas());
  const again = buildSemanticWorldGraph(atlas());

  assert.equal(graph.digest, again.digest);
  assert.ok(
    graph.settlementEdges.some(
      (edge) =>
        edge.kind === 'hierarchy' && edge.sourcePageId === id(10) && edge.targetPageId === id(11),
    ),
  );
  assert.ok(
    graph.settlementEdges.some((edge) => edge.kind === 'reference' && edge.sourcePageId === id(10)),
  );
  assert.equal(graph.digest, buildSemanticWorldGraph({ ...atlas(), referenceCount: 99 }).digest);
  assert.notEqual(
    graph.digest,
    buildSemanticWorldGraph({
      ...atlas(),
      references: [{ sourceId: id(10), targetId: id(14), count: 1 }],
    }).digest,
  );
});

test('semantic layout is deterministic and keeps anchors inside the map', () => {
  const graph = buildSemanticWorldGraph(atlas());
  const compute = new ComputeSemanticLayoutUseCase(new DeterministicSemanticLayoutPlanner());
  const first = compute.execute(graph);
  const second = compute.execute(graph);

  assert.deepEqual(first, second);
  assert.equal(first.graphDigest, graph.digest);
  for (const anchor of [...first.continents, ...first.regions, ...first.settlements]) {
    assert.ok(anchor.x >= 0.06 && anchor.x <= 0.94);
    assert.ok(anchor.y >= 0.06 && anchor.y <= 0.94);
  }
  assert.ok(first.settlements.some((anchor) => anchor.tier === 'city'));
});

test('existing semantic anchors are reused when notes evolve', () => {
  const planner = new DeterministicSemanticLayoutPlanner();
  const firstGraph = buildSemanticWorldGraph(atlas());
  const first = planner.compute(firstGraph);
  const changedAtlas = atlas();
  changedAtlas.pages.push({
    id: id(90),
    notebookId: id(1),
    title: 'New Harbor',
    characters: 1200,
    bodyBlocks: 12,
    tags: ['港口'],
    updated: '20260601000000',
  });
  changedAtlas.references.push({ sourceId: id(10), targetId: id(90), count: 2 });
  const nextGraph = buildSemanticWorldGraph(changedAtlas);
  const next = planner.compute(nextGraph, first);

  assert.notEqual(next.graphDigest, first.graphDigest);
  const oldRegions = new Map(first.regions.map((anchor) => [anchor.regionId, anchor]));
  for (const anchor of next.regions) {
    const old = oldRegions.get(anchor.regionId);
    if (old) assert.deepEqual([anchor.x, anchor.y], [old.x, old.y]);
  }
  const oldSettlements = new Map(first.settlements.map((anchor) => [anchor.pageId, anchor]));
  for (const anchor of next.settlements) {
    const old = oldSettlements.get(anchor.pageId);
    if (old) assert.deepEqual([anchor.x, anchor.y], [old.x, old.y]);
  }
  assert.equal(
    next.settlements.some((anchor) => anchor.pageId === id(90)),
    true,
  );
});

test('empty atlases produce an empty semantic graph and layout', () => {
  const graph = buildSemanticWorldGraph({ notebooks: [], pages: [], references: [] });
  assert.deepEqual(
    {
      continents: graph.continents,
      regions: graph.regions,
      settlements: graph.settlements,
      regionEdges: graph.regionEdges,
      settlementEdges: graph.settlementEdges,
    },
    {
      continents: [],
      regions: [],
      settlements: [],
      regionEdges: [],
      settlementEdges: [],
    },
  );
  const layout = new DeterministicSemanticLayoutPlanner().compute(graph);
  assert.deepEqual(layout.continents, []);
  assert.deepEqual(layout.regions, []);
  assert.deepEqual(layout.settlements, []);
});

test('manual topology validation rejects duplicate or malformed region assignments', () => {
  assert.deepEqual(
    parseSemanticTopology({
      version: 1,
      continents: [{ id: 'work', name: 'Work', regionIds: [id(1), id(2)] }],
    }),
    { version: 1, continents: [{ id: 'work', name: 'Work', regionIds: [id(1), id(2)] }] },
  );
  assert.equal(
    parseSemanticTopology({
      version: 1,
      continents: [
        { id: 'a', regionIds: [id(1)] },
        { id: 'b', regionIds: [id(1)] },
      ],
    }),
    undefined,
  );
  assert.equal(
    parseSemanticTopology({
      version: 1,
      continents: [{ id: 'bad id', regionIds: [id(1)] }],
    }),
    undefined,
  );
  assert.throws(
    () =>
      buildSemanticWorldGraph(atlas(), {
        topology: {
          version: 1,
          continents: [
            { id: 'a', regionIds: [id(1)] },
            { id: 'b', regionIds: [id(1)] },
          ],
        },
      }),
    /Invalid semantic topology/,
  );
});

test('manual topology round-trips through workspace storage', async () => {
  let stored: unknown = null;
  const fetcher: FileFetcher = async (path, options) => {
    if (path.endsWith('getFile')) {
      return { ok: true, status: stored === null ? 202 : 200, json: async () => stored };
    }
    const file = (options.body as FormData).get('file') as Blob;
    stored = JSON.parse(await file.text());
    return { ok: true, status: 200, json: async () => ({ code: 0 }) };
  };
  const store = new SiYuanWorldTopologyStore('gamify-for-siyuan', fetcher);
  const topology: SemanticTopologyConfig = {
    version: 1,
    continents: [{ id: 'work', name: '工作大陆', regionIds: [id(1), id(2)] }],
  };

  assert.equal(await store.read(), undefined);
  await store.write(topology);
  assert.deepEqual(await store.read(), topology);
  assert.equal(store.path, '/data/storage/petal/gamify-for-siyuan/world-topology.json');
});

test('semantic layout documents are validated and round-trip through workspace storage', async () => {
  const graph = buildSemanticWorldGraph(atlas());
  const layout = new DeterministicSemanticLayoutPlanner().compute(graph);
  assert.deepEqual(parseSemanticLayout(layout), layout);
  assert.equal(parseSemanticLayout({ ...layout, version: 2 }), undefined);
  assert.equal(
    parseSemanticLayout({
      ...layout,
      settlements: [{ ...layout.settlements[0], x: 'bad' }],
    }),
    undefined,
  );

  let stored: unknown = null;
  const fetcher: FileFetcher = async (path, options) => {
    if (path.endsWith('getFile')) {
      return { ok: true, status: stored === null ? 202 : 200, json: async () => stored };
    }
    const file = (options.body as FormData).get('file') as Blob;
    stored = JSON.parse(await file.text());
    return { ok: true, status: 200, json: async () => ({ code: 0 }) };
  };
  const store = new SiYuanWorldLayoutStore('gamify-for-siyuan', fetcher);

  assert.equal(await store.read(), undefined);
  await store.write(layout);
  assert.deepEqual(await store.read(), layout);
  assert.equal(store.path, '/data/storage/petal/gamify-for-siyuan/world-layout.json');
});

test('semantic layout updates persist anchors for the next generation', async () => {
  let stored: SemanticLayout | undefined;
  const store = {
    async read(): Promise<SemanticLayout | undefined> {
      return stored;
    },
    async write(layout: SemanticLayout) {
      stored = layout;
    },
  };
  const update = new UpdateSemanticLayoutUseCase(new DeterministicSemanticLayoutPlanner(), store);
  const first = await update.execute(buildSemanticWorldGraph(atlas()));
  assert.equal(first.persisted, true);
  const second = await update.execute(buildSemanticWorldGraph(atlas()));
  assert.equal(second.persisted, true);
  assert.deepEqual(second.layout.regions, first.layout.regions);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.js';
import {
  buildSemanticTerrainConstraints,
  buildSemanticWorldGraph,
  createWorldMapGenerator,
  createWorldSnapshot,
  DeterministicSemanticLayoutPlanner,
  parseWorldSnapshot,
  toWorldMapCommand,
  type GenerateWorldMapCommand,
} from '../src/features/world/index.js';

const oldAtlas: NoteAtlas = {
  notebooks: [
    { id: 'coast', name: '潮湾' },
    { id: 'wood', name: '深林' },
  ],
  pages: [
    { id: 'harbor', notebookId: 'coast', title: '旧港', characters: 900, tags: ['海洋'] },
    { id: 'grove', notebookId: 'wood', title: '树庭', characters: 800, tags: ['森林'] },
  ],
  references: [],
};
const fieldPage = {
  id: 'beacon',
  notebookId: 'coast',
  title: '灯塔手记',
  characters: 100,
  tags: ['海洋'],
};

function edition(atlas: NoteAtlas, previous?: GenerateWorldMapCommand['layout']) {
  const graph = buildSemanticWorldGraph(atlas);
  const layout = new DeterministicSemanticLayoutPlanner().compute(graph, previous);
  return {
    ...toWorldMapCommand(atlas, { seed: 190, width: 640, height: 400 }),
    resolution: 0.3,
    layout,
    terrainConstraints: buildSemanticTerrainConstraints(graph, layout),
  };
}

test('snapshot overlap highlights a new settlement and real reference on the shared map', () => {
  const before = edition(oldAtlas);
  const after = edition(
    {
      ...oldAtlas,
      pages: [...oldAtlas.pages, fieldPage],
      references: [{ sourceId: fieldPage.id, targetId: 'harbor', count: 1 }],
    },
    before.layout,
  );
  const restore = (command: GenerateWorldMapCommand) =>
    parseWorldSnapshot(JSON.parse(JSON.stringify(createWorldSnapshot(command))))!.command;
  const generator = createWorldMapGenerator();
  const original = generator.generate(before);
  const comparison = generator.compare(
    restore(before),
    restore({ ...after, width: 1280, height: 800 }),
  );
  assert.deepEqual(
    comparison.evolution!.settlements.filter(({ kind }) => kind === 'added'),
    [{ kind: 'added', name: fieldPage.title }],
  );
  assert.deepEqual(comparison.evolution!.roads, [{ kind: 'added', name: '灯塔手记 ↔ 旧港' }]);
  assert.match(comparison.svg, /class="map-evolution-place"/);
  assert.match(comparison.svg, /class="map-evolution-road"/);
  assert.match(comparison.svg, /class="map-evolution-imprint"/);
  assert.doesNotMatch(original.svg, /map-evolution-/);
  for (const old of before.layout.settlements) {
    const anchor = after.layout.settlements.find(({ pageId }) => pageId === old.pageId);
    assert.deepEqual([anchor?.x, anchor?.y], [old.x, old.y]);
    const oldMarker = [...original.draw.city, ...original.draw.town].find(
      ({ pageId }) => pageId === old.pageId,
    )!;
    const newMarker = [...comparison.draw.city, ...comparison.draw.town].find(
      ({ pageId }) => pageId === old.pageId,
    )!;
    const drift = Math.hypot(newMarker.x - oldMarker.x, newMarker.y - oldMarker.y);
    assert.ok(drift < 0.05, `${old.pageId} moved ${drift.toFixed(3)} of the map`);
  }
  const reversed = generator.compare(after, before);
  assert.ok(
    reversed.evolution!.settlements.some(
      ({ kind, name }) => kind === 'removed' && name === fieldPage.title,
    ),
  );
  assert.deepEqual(reversed.evolution!.roads, [{ kind: 'removed', name: '灯塔手记 ↔ 旧港' }]);
  assert.match(reversed.svg, /class="map-evolution-former-place"/);
});

test('a new region is named in the changes and gets a visible overlay', () => {
  const atlas = {
    ...oldAtlas,
    pages: [
      ...oldAtlas.pages,
      { ...fieldPage, id: 'pier', title: '小码头' },
      { ...fieldPage, id: 'clearing', notebookId: 'wood', title: '林间空地' },
    ],
  };
  const before = edition(atlas);
  const after = edition(
    {
      ...atlas,
      notebooks: [...atlas.notebooks, { id: 'frontier', name: '边境' }],
      pages: [...atlas.pages, { ...fieldPage, notebookId: 'frontier' }],
    },
    before.layout,
  );
  const { evolution, svg } = createWorldMapGenerator().compare(before, after);
  assert.ok(evolution!.regions.some(({ kind, name }) => kind === 'added' && name === '边境'));
  assert.ok(svg.includes('class="map-evolution-region-gains"'), JSON.stringify(evolution));
});

test('identical snapshots have no changes, and incompatible editions are rejected', () => {
  const command = edition(oldAtlas);
  const generator = createWorldMapGenerator();
  assert.deepEqual(generator.compare(command, command).evolution, {
    settlements: [],
    roads: [],
    regions: [],
  });
  for (const changes of [
    { seed: 191 },
    { resolution: 0.25 },
    { height: 500 },
    { layout: undefined },
  ]) {
    assert.throws(
      () => generator.compare(command, { ...command, ...changes }),
      /没有可对照的坐标系/,
    );
  }
});

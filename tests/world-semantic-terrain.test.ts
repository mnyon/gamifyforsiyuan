import test from 'node:test';
import assert from 'node:assert/strict';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.js';
import {
  buildSemanticTerrainConstraints,
  buildSemanticWorldGraph,
  DeterministicSemanticLayoutPlanner,
  toWorldMapCommand,
} from '../src/features/world/index.js';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.js';

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');

function atlas(): NoteAtlas {
  const notebooks = [
    { id: id(1), name: '山脊' },
    { id: id(2), name: '潮湾' },
    { id: id(3), name: '田原' },
  ];
  const tags = ['山地', '水域', '农田'];
  const pages = Array.from({ length: 24 }, (_, index) => ({
    id: id(10 + index),
    notebookId: notebooks[index % notebooks.length].id,
    title: tags[index % tags.length] + ' ' + (index + 1),
    characters: 240 + index * 31,
    bodyBlocks: 2 + (index % 7),
    tags: [tags[index % tags.length]],
    updated: '2026' + String((index % 9) + 1).padStart(2, '0') + '01000000',
  }));
  const references = pages.slice(1).map((page, index) => ({
    sourceId: pages[index].id,
    targetId: page.id,
    count: index % 3 === 0 ? 3 : 1,
  }));
  return {
    notebooks,
    pages,
    references,
    referenceCount: references.length,
    regionReferences: [
      { sourceNotebookId: id(1), targetNotebookId: id(2), count: 4 },
      { sourceNotebookId: id(2), targetNotebookId: id(3), count: 2 },
    ],
  };
}

test('terrain constraints derive elevation bias from region tags', () => {
  const graph = buildSemanticWorldGraph(atlas());
  const layout = new DeterministicSemanticLayoutPlanner().compute(graph);
  const constraints = buildSemanticTerrainConstraints(graph, layout);
  const mountain = constraints.regions.find((region) => region.regionId === id(1));
  const water = constraints.regions.find((region) => region.regionId === id(2));
  const settlementCount = graph.settlements.length;

  assert.ok(mountain && water);
  assert.ok(mountain.elevationBias > water.elevationBias);
  assert.equal(constraints.settlements.length, settlementCount);
  assert.ok(constraints.settlements.every((settlement) => settlement.landBias === 1));
  for (const settlement of constraints.settlements) {
    const anchor = layout.settlements.find((item) => item.pageId === settlement.pageId);
    assert.ok(anchor);
    assert.deepEqual([settlement.x, settlement.y], [anchor.x, anchor.y]);
  }
});

test('semantic terrain generation keeps settlements on land and near their anchors', () => {
  const graph = buildSemanticWorldGraph(atlas());
  const layout = new DeterministicSemanticLayoutPlanner().compute(graph);
  const constraints = buildSemanticTerrainConstraints(graph, layout);
  const command = {
    ...toWorldMapCommand(atlas(), { width: 320, height: 200, seed: 0x51e4a17c }),
    resolution: 0.32,
  };
  const generator = createWorldMapGenerator();
  const base = generator.generate(command);
  const semantic = generator.generate({
    ...command,
    layout,
    terrainConstraints: constraints,
  });

  assert.notEqual(semantic.svg, base.svg);
  assert.equal(semantic.map.cities.length, base.map.cities.length);
  assert.equal(semantic.map.towns.length, base.map.towns.length);
  assert.ok(semantic.map.land);
  for (const city of semantic.map.cities) {
    assert.equal(semantic.map.land[city.faceId], 1);
    const anchor = layout.settlements.find((item) => item.pageId === city.pageId);
    if (anchor) {
      const face = semantic.map.graph.faces[city.faceId];
      const x = (face.site.x - semantic.map.extents.minx) / semantic.map.extents.width;
      const y = (face.site.y - semantic.map.extents.miny) / semantic.map.extents.height;
      assert.ok(Math.hypot(x - anchor.x, y - anchor.y) < 0.2);
    }
  }
  for (const town of semantic.map.towns) {
    assert.equal(semantic.map.land[town.faceId], 1);
  }
});

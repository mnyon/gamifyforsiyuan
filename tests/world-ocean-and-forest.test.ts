import test from 'node:test';
import assert from 'node:assert/strict';
import { forestTextureCatchments } from '../src/features/world/adapters/texture/ForestTextureCatchments.js';
import { projectOcean } from '../src/features/world/adapters/rendering/MapOceanProjector.js';
import { renderOceanLayer } from '../src/features/world/adapters/rendering/MapOceanRenderer.js';
import { extractCoastlines } from '../src/features/world/adapters/features/PolylineLandmarkExtractor.js';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.js';
import { ElevationField } from '../src/features/world/domain/ElevationField.js';
import { Extent2d } from '../src/features/world/domain/Extent2d.js';
import { pointInPolygon, type WorldPoint } from '../src/features/world/domain/SpatialPrimitives.js';
import { buildVoronoiGraph } from '../src/features/world/domain/WorldGraph.js';
import type { TerrainTextureInput } from '../src/features/world/application/texture/TerrainTextureRepository.js';

const extents = new Extent2d(0, 0, 1, 1);
const sites = Array.from({ length: 41 ** 2 }, (_, index) => ({
  x: ((index % 41) - 4 + (index % 7) / 18) / 32,
  y: (Math.floor(index / 41) - 4 + (index % 11) / 26) / 32,
}));
const graph = buildVoronoiGraph(sites, extents.expand(0.1));

const inOcean = (outline: WorldPoint[][], point: WorldPoint): boolean =>
  outline.reduce((wet, loop) => wet !== pointInPolygon(point, loop), false);

test('exterior sea wraps islands and land at the frame, leaving enclosed lakes outside the ocean', () => {
  const land = Uint8Array.from(graph.faces, ({ site: { x, y } }) => {
    const island = x > 0.35 && x < 0.77 && y > 0.22 && y < 0.85;
    const lake = x > 0.47 && x < 0.65 && y > 0.39 && y < 0.65;
    return Number((island && !lake) || (x < 0.07 && y < 0.19));
  });
  const contours = extractCoastlines(graph, land);
  const ocean = projectOcean(graph, land, extents);
  assert.ok(ocean);
  assert.ok(
    ocean.outlines.every((line) => line[0].x === line.at(-1)?.x && line[0].y === line.at(-1)?.y),
  );
  assert.deepEqual(
    ocean.shores,
    contours.filter((line) => line.some(({ x }) => x < 0.4 || x > 0.7)),
  );
  assert.equal(inOcean(ocean.outlines, { x: 0.15, y: 0.52 }), true);
  assert.equal(inOcean(ocean.outlines, { x: 0.56, y: 0.52 }), false);
  assert.equal(inOcean(ocean.outlines, { x: 0.41, y: 0.52 }), false);
  assert.equal(inOcean(ocean.outlines, { x: 0.02, y: 0.05 }), false);

  const { draw } = createWorldMapGenerator().generate({
    seed: 19,
    width: 640,
    height: 400,
    resolution: 0.3,
  });
  for (const width of [640, 1280]) {
    const height = (width * 5) / 8;
    const markup = renderOceanLayer(
      { ...draw, width, height, ocean, label: [] },
      '#2b241c',
      width / 640,
    );
    const waves = markup.match(/class="map-ocean-waves" d="([^"]+)"/)?.[1];
    assert.ok(waves);
    assert.match(markup, /clip-path="url\(#map-ocean-bounds\)"/);
    const starts = [...waves.matchAll(/M([\d.]+),([\d.]+)/g)];
    assert.ok(starts.length > 5);
    for (const [, x, y] of starts) {
      assert.ok(inOcean(ocean.outlines, { x: Number(x) / width, y: Number(y) / height }));
    }
  }
  assert.equal(projectOcean(graph, new Uint8Array(graph.faces.length).fill(1), extents), undefined);
  const lakeOnly = Uint8Array.from(graph.faces, ({ site }) =>
    Number(Math.hypot(site.x - 0.5, site.y - 0.5) > 0.2),
  );
  assert.equal(projectOcean(graph, lakeOnly, extents), undefined);
});

test('a cramped woodland can reach nearby vacant land without taking a neighboring forest or changing territories', () => {
  const land = Uint8Array.from(graph.faces, ({ site: { x, y } }) => Number(x < 0.12 || y > 0.56));
  const anchor = graph.faces.find(
    ({ site }) => site.x > 0.07 && site.x < 0.11 && site.y > 0.4 && site.y < 0.44,
  )!;
  const regionOwner = Int32Array.from(graph.faces, ({ id, site }) => {
    if (!land[id]) return -1;
    if (id === anchor.id) return 0;
    if (site.x < 0.12 || site.x > 0.4) return 1;
    if (site.x > 0.2) return 2;
    return -1;
  });
  const input: TerrainTextureInput = {
    graph,
    extents,
    land,
    height: new ElevationField(graph),
    slope: { gradient: [], angle: new Float64Array(graph.faces.length) },
    regionOwner,
    regionIds: ['woodland', 'fields', 'other-woodland'],
    regions: [],
    settlements: [{ faceId: anchor.id, regionId: 'woodland' }],
  };
  const original = regionOwner.slice();
  const { owner, influence } = forestTextureCatchments(input, [1, 0, 1]);
  assert.deepEqual(regionOwner, original);
  assert.ok(graph.faces.some(({ id }) => land[id] && original[id] < 0 && owner[id] === 0));
  assert.ok(graph.faces.some(({ id }) => original[id] === 1 && owner[id] === 0));
  for (const { id, centroid } of graph.faces) {
    if (!land[id] || original[id] === 2) assert.equal(influence[id], 0);
    const center = anchor.centroid;
    if (Math.hypot(centroid.x - center.x, centroid.y - center.y) >= 0.26) {
      assert.equal(influence[id], 0);
    }
  }
  assert.deepEqual(forestTextureCatchments(input, [0.2, 0, 1]).owner, original);
});

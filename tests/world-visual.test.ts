import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { toWorldMapCommand } from '../src/features/world/application/NoteAtlasMapper.js';
import { PARCHMENT_INK } from '../src/features/world/application/rendering/MapTheme.js';
import { renderMapSvg } from '../src/features/world/adapters/rendering/SvgMapDrawingRenderer.js';
import {
  MapSymbolLibrary,
  parseMapSymbolPack,
} from '../src/features/world/adapters/rendering/MapSymbols.js';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.js';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.js';
import { pointInPolygon } from '../src/features/world/domain/SpatialPrimitives.js';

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
      characters: 800,
      tags: ['port', 'farm'],
      updated: '20260101000000',
    },
    {
      id: id(11),
      notebookId: id(2),
      title: 'Mountain',
      characters: 600,
      tags: ['mountain'],
      updated: '20260201000000',
    },
    {
      id: id(12),
      notebookId: id(1),
      title: 'Market',
      characters: 400,
      tags: ['market'],
      updated: '20260301000000',
    },
    {
      id: id(13),
      notebookId: id(2),
      title: 'Forest',
      characters: 300,
      tags: ['forest'],
      updated: '20260401000000',
    },
  ],
  references: [
    { sourceId: id(10), targetId: id(11), count: 3, directCount: 1 },
    { sourceId: id(11), targetId: id(12), count: 1 },
  ],
  referenceCount: 2,
});

test('long map names leave room for nearby labels and keep the complete note title on the marker', () => {
  const notes = atlas();
  const common = '长风海岸航路测绘与历年驻守观测档案汇编补录';
  notes.pages[0].title = common.repeat(3) + '北港';
  notes.pages[1].title = common.repeat(3) + '南关';
  notes.notebooks[0].name = '边境交通水系和旧版地图考据总目录'.repeat(6);
  const generator = createWorldMapGenerator();
  for (const width of [640, 1280]) {
    const height = (width * 5) / 8;
    const { draw, svg, chronicleFacts } = generator.generate({
      ...toWorldMapCommand(notes, { width, height }),
      resolution: 0.2,
    });
    for (const page of notes.pages.slice(0, 2)) {
      const label = draw.label.find(({ text }) => text === page.title);
      assert.ok(label?.lines);
      assert.equal(label.lines.length, 2);
      assert.match(label.lines[1], new RegExp(`^….*${page.title.slice(-2)}$`));
      assert.ok(label.extents.maxx - label.extents.minx <= 0.23 + 1e-6);
      assert.ok(draw.city.some((city) => city.pageId === page.id && city.name === page.title));
      assert.ok(svg.includes(`data-title="${page.title}"`));
      assert.ok(chronicleFacts.settlements.some((settlement) => settlement.pageId === page.id));
    }
    for (const { extents } of draw.label) {
      assert.ok(extents.minx > 0 && extents.maxx < 1);
      assert.ok(extents.miny > 0 && extents.maxy < 1);
    }
  }
});

test('visual chrome is deterministic, monochrome and complete', () => {
  const command = {
    ...toWorldMapCommand(atlas(), { width: 480, height: 300 }),
    resolution: 0.3,
  };
  const generator = createWorldMapGenerator();
  const first = generator.generate(command);
  const second = generator.generate(command);

  assert.equal(first.svg, second.svg);
  assert.ok(first.draw.texture.some((mark) => mark.kind === 'mountain'));
  assert.ok(first.draw.texture.some((mark) => mark.kind === 'forest'));
  assert.doesNotMatch(first.svg, /class="map-shore-waves"/);
  assert.match(first.svg, /class="map-ocean"/);
  assert.match(first.svg, /id="paper-grain"/);
  assert.match(first.svg, /id="map-vignette"/);
  assert.match(first.svg, /笔记世界/);
  assert.match(first.svg, /class="map-legend-sheet" x="8" y="304"/);
  assert.match(first.svg, /图例/);
  assert.match(first.svg, /主干道/);
  assert.match(first.svg, /class="map-road map-road-main"/);
  assert.match(first.svg, /class="map-label map-label-city"/);
  assert.match(first.svg, /class="map-settlement-symbol map-settlement-city"/);
  assert.match(first.svg, /class="map-settlement-symbol map-settlement-town"/);
  assert.match(first.svg, /小径/);
  assert.match(first.svg, />N<\/text>/);
  assert.match(first.svg, /data-page-id=/);
  assert.match(first.svg, /data-meta=/);
  assert.match(first.svg, /#port/);
  assert.match(first.svg, /fill="transparent" stroke="none" pointer-events="all"/);
  assert.match(first.svg, /<title>Harbor<\/title>/);
  assert.match(first.svg, /id="map-symbol-peak"/);
  assert.match(first.svg, /id="map-symbol-ripple"/);
  assert.match(first.svg, /id="map-symbol-tree"/);
  assert.match(first.svg, /<use href="#map-symbol-landmark-port"/);
  assert.match(first.svg, /<use href="#map-symbol-landmark-farm"/);
  assert.match(first.svg, /<use href="#map-symbol-landmark-mountain"/);
  assert.match(first.svg, /<use href="#map-symbol-landmark-market"/);
  assert.doesNotMatch(first.svg, /<script|javascript:/i);

  const colors = new Set(
    [...first.svg.matchAll(/#[0-9a-fA-F]{6}/g)].map((match) => match[0].toLowerCase()),
  );
  assert.deepEqual([...colors].sort(), ['#2b241c', '#f4ecd8']);
  assert.equal(
    createHash('sha256').update(first.svg).digest('hex'),
    'b4559e1b21c964a4b8a6021fbbd4fc25111decba1042bff9808d27b6ff43d4e0',
  );
  const terrainClearance = renderMapSvg({
    ...first.draw,
    width: 100,
    height: 100,
    city: [],
    town: [],
    site: [],
    label: [],
    contour: [],
    river: [],
    road: [
      {
        points: [
          { x: 0.1, y: 0.5 },
          { x: 0.9, y: 0.5 },
        ],
        weight: 1,
        direct: true,
        hierarchy: false,
      },
    ],
    texture: [
      { x: 0.25, y: 0.5, kind: 'mountain', strength: 0.8 },
      { x: 0.25, y: 0.2, kind: 'mountain', strength: 0.8 },
    ],
  });
  const hills = /class="map-hill-texture"[^>]*>(.*?)<\/g>/.exec(terrainClearance)?.[1];
  assert.ok(hills, 'mountain texture remains available after clearance');
  assert.equal([...hills.matchAll(/<path /g)].length, 1);

  const featured = renderMapSvg({
    ...first.draw,
    feature: [
      {
        kind: 'range',
        points: [
          { x: 0.2, y: 0.4 },
          { x: 0.5, y: 0.3 },
          { x: 0.8, y: 0.5 },
        ],
        importance: 0.8,
        label: 'Ridge',
      },
    ],
    river: [
      [
        { x: 0.1, y: 0.7 },
        { x: 0.13, y: 0.72 },
      ],
      [
        { x: 0.2, y: 0.8 },
        { x: 0.4, y: 0.6 },
        { x: 0.6, y: 0.7 },
        { x: 0.8, y: 0.5 },
      ],
    ],
  });
  assert.match(featured, /class="map-ridge"/);
  assert.match(featured, /class="map-peaks"/);
  const peaks = [
    ...featured.matchAll(/<use href="#map-symbol-(peak|peak-crag|foothill)"[^>]+height="([^"]+)"/g),
  ];
  assert.equal(peaks.filter((peak) => peak[1] === 'foothill').length, 2);
  assert.ok(peaks.some((peak) => peak[1] === 'peak-crag'));
  assert.ok(
    Math.max(...peaks.map((peak) => Number(peak[2]))) >
      2 * Number(peaks.find((peak) => peak[1] === 'foothill')?.[2]),
  );
  assert.doesNotMatch(featured, /class="map-ridge-line"/);
  assert.match(featured, /class="map-river-tributary"/);
  assert.equal([...featured.matchAll(/class="map-river-bank"/g)].length, 2);
  assert.match(featured, /class="map-river-ripples"/);
  assert.doesNotMatch(featured, /<script|javascript:/i);

  const forested = renderMapSvg({
    ...first.draw,
    city: [],
    town: [],
    site: [],
    label: [],
    contour: [],
    river: [],
    road: [
      {
        points: [
          { x: 0.1, y: 0.525 },
          { x: 0.9, y: 0.525 },
        ],
        weight: 1,
        direct: true,
        hierarchy: false,
      },
    ],
    texture: [
      { x: 0.2, y: 0.54, kind: 'forest', strength: 0.8 },
      { x: 0.3, y: 0.7, kind: 'forest', strength: 0.5 },
      { x: 0.35001, y: 0.7, kind: 'forest', strength: 0.5 },
      { x: 0.65, y: 0.7, kind: 'farm', strength: 0.5, angle: 12 },
      { x: 0.78, y: 0.525, kind: 'farm', strength: 0.5, angle: 12 },
    ],
  });
  assert.match(forested, /class="map-forest-texture"/);
  assert.equal([...forested.matchAll(/<use href="#map-symbol-tree(?:-canopy)?"/g)].length, 2);
  assert.match(forested, /<use href="#map-symbol-tree-canopy"/);
  assert.equal([...forested.matchAll(/class="map-field"/g)].length, 1);

  assert.ok(parseMapSymbolPack([{ id: 'safe', viewBox: '0 0 8 8', body: '<path d="M0 0L8 8"/>' }]));
  assert.equal(
    parseMapSymbolPack([{ id: 'unsafe', viewBox: '0 0 8 8', body: '<script/>' }]),
    undefined,
  );
  assert.ok(
    parseMapSymbolPack([
      {
        id: 'embedded',
        viewBox: '0 0 8 8',
        body: '<image href="data:image/png;base64,iVBORw0KGgo=" width="8" height="8"/>',
      },
    ]),
  );
  assert.equal(
    parseMapSymbolPack([
      {
        id: 'remote',
        viewBox: '0 0 8 8',
        body: '<image href="https://example.com/a.png" width="8" height="8"/>',
      },
    ]),
    undefined,
  );
  assert.equal(
    parseMapSymbolPack([
      {
        id: 'vector-image',
        viewBox: '0 0 8 8',
        body: '<image href="data:image/svg+xml;base64,PHN2Zz4=" width="8" height="8"/>',
      },
    ]),
    undefined,
  );
  const customSymbols = new MapSymbolLibrary([
    { id: 'peak', viewBox: '0 0 8 8', body: '<path d="M0 8L4 0L8 8Z"/>' },
  ]);
  assert.match(customSymbols.defs(), /id="map-symbol-peak"/);

  const themed = renderMapSvg(first.draw, {
    ...PARCHMENT_INK,
    id: 'test',
    background: '#ffffff',
    ink: '#000000',
    inkRgb: '0,0,0',
    chrome: { title: false, compass: false, scale: false, legend: false },
  });
  assert.match(themed, /fill="#ffffff"/);
  assert.match(themed, /stroke="#000000"/);
  assert.doesNotMatch(themed, /图例/);
});

test('mixed-region field and shore marks follow eligible land and water faces', () => {
  const notes = atlas();
  notes.pages[0].tags = ['port', 'farm', 'water'];
  notes.pages[2].tags = ['market', 'forest'];
  const command = toWorldMapCommand(notes, { width: 640, height: 400, seed: 0x5e4a17c });
  assert.equal(
    command.semantics?.regions.find((region) => region.id === id(1))?.texture?.kind,
    'forest',
  );
  const { map, svg } = createWorldMapGenerator().generate(command);
  const fields = map.terrainTextures.filter((mark) => mark.kind === 'farm');
  const shores = map.terrainTextures.filter((mark) => mark.kind === 'water');
  assert.ok(fields.length > 0);
  assert.ok(shores.length > 0);
  assert.match(svg, /class="map-farm-texture"/);
  assert.match(svg, /class="map-shore-waves"/);

  const graph = map.requireGraph();
  const { regionIds, regionOwner } = map.requireTerritory();
  const { land, slope } = map.requireHydrology();
  const height = map.requireHeight();
  const heightLimit = Math.max(0.12, height.max() * 0.53);
  const waterPolygons = graph.faces
    .filter((face) => !land[face.id])
    .map((face) => face.vertices.map((vertex) => graph.vertices[vertex].position));
  assert.ok(shores.some((shore) => shore.strokes.length === 2));
  for (const field of fields) {
    const face = graph.faces.find(
      ({ centroid }) => centroid.x === field.position.x && centroid.y === field.position.y,
    );
    assert.ok(face);
    assert.equal(land[face.id], 1);
    assert.equal(regionIds[regionOwner[face.id]], id(1));
    assert.ok(slope.angle[face.id] <= 0.16);
    assert.ok(height.get(face.id) <= heightLimit);
  }
  for (const shore of shores) {
    const edge = graph.edges.find(({ v1, v2 }) => {
      const a = graph.vertices[v1].position;
      const b = graph.vertices[v2].position;
      return (
        a.x + (b.x - a.x) * 0.5 === shore.position.x && a.y + (b.y - a.y) * 0.5 === shore.position.y
      );
    });
    assert.ok(edge && edge.f2 >= 0);
    assert.notEqual(land[edge.f1], land[edge.f2]);
    const [landFace, waterFace] = land[edge.f1] ? [edge.f1, edge.f2] : [edge.f2, edge.f1];
    assert.equal(regionIds[regionOwner[landFace]], id(1));
    const waterPolygon = graph.faces[waterFace].vertices.map(
      (vertex) => graph.vertices[vertex].position,
    );
    assert.ok(shore.strokes.at(-1)?.every((point) => pointInPolygon(point, waterPolygon)));
    assert.ok(
      shore.strokes
        .flat()
        .every((point) => waterPolygons.some((polygon) => pointInPolygon(point, polygon))),
    );
  }
});

test('visual chrome scales for larger exports', () => {
  const command = {
    ...toWorldMapCommand(atlas(), { width: 960, height: 600 }),
    resolution: 0.4,
  };
  const result = createWorldMapGenerator().generate(command);

  assert.match(result.svg, /图例/);
  assert.match(result.svg, /主干道/);
  assert.match(result.svg, /城市边界/);
  assert.ok(result.draw.texture.length > 0);
  assert.ok(result.svg.length > 5000);
});

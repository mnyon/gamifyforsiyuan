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

test('visual chrome is deterministic, monochrome and complete', () => {
  const command = {
    ...toWorldMapCommand(atlas(), { width: 480, height: 300 }),
    resolution: 0.3,
  };
  const generator = createWorldMapGenerator();
  const first = generator.generate(command);
  const second = generator.generate(command);

  assert.equal(first.svg, second.svg);
  assert.ok(first.draw.texture.length > 0);
  assert.match(first.svg, /id="paper-grain"/);
  assert.match(first.svg, /id="map-vignette"/);
  assert.match(first.svg, /笔记世界/);
  assert.match(first.svg, /class="map-legend-sheet" x="8" y="304"/);
  assert.match(first.svg, /图例/);
  assert.match(first.svg, /主干道/);
  assert.match(first.svg, /class="map-road map-road-main"/);
  assert.match(first.svg, /class="map-label map-label-city"/);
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
    'e2b17f527d9cf03b0fd5b48b7847619b9bab9a5bb04cd1c037d3f5ffbb51d14c',
  );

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
  assert.match(featured, /<use href="#map-symbol-peak"/);
  assert.match(featured, /class="map-river-tributary"/);
  assert.equal([...featured.matchAll(/class="map-river-bank"/g)].length, 2);
  assert.match(featured, /class="map-river-ripples"/);
  assert.doesNotMatch(featured, /<script|javascript:/i);

  const forested = renderMapSvg({
    ...first.draw,
    texture: [
      { x: 0.2, y: 0.3, kind: 'forest', strength: 0.8 },
      { x: 0.26, y: 0.34, kind: 'forest', strength: 0.5 },
    ],
  });
  assert.match(forested, /class="map-forest-texture"/);
  assert.match(forested, /<use href="#map-symbol-tree"/);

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

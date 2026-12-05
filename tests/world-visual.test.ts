import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { toWorldMapCommand } from '../src/features/world/application/NoteAtlasMapper.ts';
import { PARCHMENT_INK } from '../src/features/world/application/rendering/MapTheme.ts';
import { renderMapSvg } from '../src/features/world/adapters/rendering/SvgMapDrawingRenderer.ts';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.ts';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.ts';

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
  assert.match(first.svg, /图例/);
  assert.match(first.svg, /主干道/);
  assert.match(first.svg, /小径/);
  assert.match(first.svg, />N<\/text>/);
  assert.match(first.svg, /data-page-id=/);
  assert.match(first.svg, /data-meta=/);
  assert.match(first.svg, /#port/);
  assert.match(first.svg, /fill="transparent" stroke="none" pointer-events="all"/);
  assert.match(first.svg, /<title>Harbor<\/title>/);
  assert.doesNotMatch(first.svg, /<script|javascript:/i);

  const colors = new Set(
    [...first.svg.matchAll(/#[0-9a-fA-F]{6}/g)].map((match) => match[0].toLowerCase()),
  );
  assert.deepEqual([...colors].sort(), ['#2b241c', '#f4ecd8']);
  assert.equal(
    createHash('sha256').update(first.svg).digest('hex'),
    '94e2eb981c76ed42b6ea50a7d4f1fee74c71d55c154e296a5c1e741184d23bda',
  );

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

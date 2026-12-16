import test from 'node:test';
import assert from 'node:assert/strict';
import { toWorldMapCommand } from '../src/features/world/application/NoteAtlasMapper.js';
import {
  regionalNote,
  selectRegionalNotes,
} from '../src/features/world/application/semantics/RegionalNotes.js';
import { regionalRoutes } from '../src/features/world/adapters/rendering/RegionalMapDrawing.js';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.js';
import type { NoteAtlas, NotePage } from '../src/features/world/domain/NoteAtlas.js';

const regionId = 'river-country';
const page = (id: string, parentPageId: string | null = null): NotePage => ({
  id,
  notebookId: regionId,
  parentPageId,
  title: id,
  characters: parentPageId ? 1 : 900,
  path: parentPageId ? `/${parentPageId}/${id}` : `/${id}`,
  tags: parentPageId ? ['library'] : [],
});

test('regional selection gives each directory a turn and preserves the true parent and path', () => {
  const pages = [
    page('A'),
    page('B'),
    ...Array.from({ length: 18 }, (_, index) => page(`A-${index}`, 'A')),
    page('B-1', 'B'),
    page('A-1-child', 'A-1'),
  ];
  const notes = selectRegionalNotes(pages, []);
  assert.equal(notes.length, 12);
  assert.deepEqual(
    notes.slice(0, 2).map(({ id }) => id),
    ['A', 'B'],
  );
  assert.ok(notes.some(({ id }) => id === 'B-1'));
  assert.deepEqual(selectRegionalNotes([...pages].reverse(), []), notes);
  assert.deepEqual(regionalNote(notes.find(({ id }) => id === 'B-1')!), {
    pageId: 'B-1',
    title: 'B-1',
    parentPageId: 'B',
    directory: 'B',
    tags: ['library'],
  });
});

test('a regional drawing adds local places and verified links over identical world geography', () => {
  const atlas: NoteAtlas = {
    notebooks: [{ id: regionId, name: '河谷' }],
    pages: [
      page('River Town'),
      page('Archives'),
      ...Array.from({ length: 8 }, (_, index) => page(`Journal ${index}`, 'Archives')),
    ],
    references: [],
  };
  const command = { ...toWorldMapCommand(atlas, { seed: 19 }), resolution: 0.3 };
  const generator = createWorldMapGenerator();
  const overview = generator.generate(command);
  const selected = selectRegionalNotes(atlas.pages, command.semantics!.settlements).map(
    regionalNote,
  );
  const request = {
    regionId,
    notes: selected,
    references: [{ sourceId: 'River Town', targetId: selected[0].pageId, count: 2 }],
  };
  const local = generator.generate(command, undefined, request);
  const { city, contour, ocean, town, road, label, site } = overview.draw;
  assert.deepEqual(local.draw.city, city);
  assert.deepEqual(local.draw.contour, contour);
  assert.deepEqual(local.draw.ocean, ocean);
  assert.deepEqual(local.draw.town.slice(0, town.length), town);
  assert.deepEqual(local.draw.road.slice(0, road.length), road);
  assert.deepEqual(local.draw.label.slice(0, label.length), label);
  assert.deepEqual(local.draw.site.slice(0, site.length), site);
  assert.deepEqual(local.chronicleFacts, overview.chronicleFacts);
  assert.ok(local.regionalFrame);
  assert.ok(local.draw.town.filter(({ regional }) => regional).length >= 4);
  assert.match(local.svg, /map-road-hierarchy map-regional-road/);
  assert.match(local.svg, /map-road-trail map-regional-road/);
  assert.match(local.svg, /map-regional-site/);
  assert.doesNotMatch(overview.svg, /map-regional-(town|road|site)/);
  assert.equal(generator.generate(command, undefined, request).svg, local.svg);
  const routes = regionalRoutes(request, new Set(atlas.pages.map(({ id }) => id)), []);
  assert.equal(routes.filter(({ kind }) => kind === 'reference').length, 1);
  assert.ok(
    routes
      .filter(({ kind }) => kind === 'hierarchy')
      .every(({ sourcePageId }) => sourcePageId === 'Archives'),
  );
});

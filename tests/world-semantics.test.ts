import test from 'node:test';
import assert from 'node:assert/strict';
import { toWorldMapCommand, atlasSeed } from '../src/features/world/application/NoteAtlasMapper.js';
import { projectNoteAtlas } from '../src/features/world/application/semantics/ProjectNoteAtlas.js';
import { worldScale } from '../src/features/world/application/semantics/WorldScale.js';
import {
  DEFAULT_SEMANTIC_PROFILE,
  type SemanticProfile,
} from '../src/features/world/application/semantics/SemanticRules.js';
import { classifySiteKind } from '../src/features/world/adapters/sites/SettlementSitePlanner.js';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.js';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.js';

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');

const sample = (): NoteAtlas => ({
  notebooks: [
    { id: id(1), name: 'Alpha' },
    { id: id(2), name: 'Beta' },
  ],
  pages: [
    {
      id: id(10),
      notebookId: id(1),
      title: 'Harbor',
      characters: 1200,
      bodyBlocks: 30,
      tags: ['port', 'trade'],
      created: '20200101000000',
      updated: '20260101000000',
      assets: [
        { path: 'assets/harbor.png', count: 1 },
        { path: 'assets/charter.pdf', count: 2 },
      ],
    },
    {
      id: id(11),
      notebookId: id(2),
      title: 'Lighthouse',
      characters: 400,
      bodyBlocks: 10,
      tags: ['coast'],
      created: '20210101000000',
      updated: '20250101000000',
    },
    {
      id: id(12),
      notebookId: id(1),
      title: 'Market',
      characters: 900,
      bodyBlocks: 25,
      tags: ['trade'],
      created: '20220101000000',
      updated: '20260601000000',
      parentPageId: id(10),
    },
    {
      id: id(13),
      notebookId: id(2),
      title: 'Archive',
      characters: 700,
      bodyBlocks: 15,
      tags: ['library'],
      created: '20190101000000',
      updated: '20230101000000',
      parentPageId: id(11),
    },
    {
      id: id(14),
      notebookId: id(1),
      title: 'Orchard',
      characters: 200,
      bodyBlocks: 5,
      tags: ['farm'],
      created: '20230101000000',
      updated: '20240101000000',
      parentPageId: id(12),
    },
    {
      id: id(15),
      notebookId: id(2),
      title: 'Watchtower',
      characters: 100,
      bodyBlocks: 3,
      tags: [],
      created: '20240101000000',
      updated: '20240501000000',
    },
  ],
  references: [
    { sourceId: id(10), targetId: id(11), count: 4, directCount: 2 },
    { sourceId: id(10), targetId: id(12), count: 2, directCount: 1 },
    { sourceId: id(11), targetId: id(10), count: 1 },
    { sourceId: id(12), targetId: id(10), count: 3 },
    { sourceId: id(13), targetId: id(10), count: 2 },
    { sourceId: id(14), targetId: id(12), count: 1 },
    { sourceId: id(15), targetId: id(13), count: 1 },
    { sourceId: id(10), targetId: id(15), count: 1 },
  ],
});

test('projects notes into deterministic regions, settlements, routes and landmarks', () => {
  const atlas = sample();
  const semantics = projectNoteAtlas(atlas);

  assert.equal(semantics.version, 1);
  assert.equal(semantics.regions.length, 2);
  assert.equal(semantics.regions[0].name, 'Alpha');
  assert.equal(semantics.regions[0].pageCount, 3);
  assert.equal(semantics.regions[0].characters, 2300);
  assert.equal(semantics.regions[0].traits.port, 1);
  assert.equal(semantics.regions[0].traits.market, 2);
  assert.equal(semantics.regions[0].traits.farm, 1);
  assert.deepEqual(semantics.regions[0].dominantTags, ['trade', 'farm', 'port']);
  assert.deepEqual(semantics.regions[1].dominantTags, ['coast', 'library']);

  assert.equal(semantics.settlements.length, 5);
  assert.equal(semantics.settlements.filter((settlement) => settlement.tier === 'city').length, 3);
  assert.equal(semantics.settlements.filter((settlement) => settlement.tier === 'town').length, 2);
  assert.equal(semantics.settlements[0].title, 'Harbor');
  assert.equal(semantics.settlements[0].weight, 1);
  assert.equal(semantics.settlements[0].childCount, 1);
  assert.equal(semantics.settlements[0].depth, 0);
  assert.equal(semantics.settlements[0].assetCount, 3);
  assert.deepEqual(semantics.settlements[0].tags, ['port', 'trade']);
  assert.equal(semantics.settlements[0].updated, '20260101000000');
  assert.ok(semantics.settlements[0].age >= 0 && semantics.settlements[0].age <= 1);
  assert.ok(semantics.settlements[0].activity >= 0 && semantics.settlements[0].activity <= 1);
  const market = semantics.settlements.find((settlement) => settlement.pageId === id(12))!;
  assert.equal(market.parentPageId, id(10));
  assert.equal(market.depth, 1);
  assert.equal(market.activity, 1);
  assert.ok(semantics.settlements[1].weight < semantics.settlements[0].weight);

  // Orchard is not one of the five selected settlements, so its edge is dropped.
  assert.equal(semantics.routes.length, 9);
  assert.equal(semantics.routes.filter((route) => route.kind === 'hierarchy').length, 2);
  assert.ok(
    semantics.routes.some(
      (route) =>
        route.kind === 'hierarchy' &&
        route.sourcePageId === id(11) &&
        route.targetPageId === id(13),
    ),
  );
  assert.ok(
    semantics.routes.every(
      (route) => route.sourcePageId !== id(14) && route.targetPageId !== id(14),
    ),
  );
  assert.ok(semantics.landmarks.some((landmark) => landmark.tag === 'port'));
  // Orchard is not selected, so its tags stay out of the bounded landmark list.
  assert.ok(!semantics.landmarks.some((landmark) => landmark.tag === 'farm'));
  assert.equal(semantics.resources.length, 2);
  assert.deepEqual(
    semantics.resources.map((resource) => resource.path),
    ['assets/charter.pdf', 'assets/harbor.png'],
  );
  assert.deepEqual(projectNoteAtlas(atlas), semantics);
});

test('empty atlas projects to empty semantics and handles sparse pages', () => {
  assert.deepEqual(projectNoteAtlas({ notebooks: [], pages: [], references: [] }), {
    version: 1,
    regions: [],
    settlements: [],
    routes: [],
    landmarks: [],
    resources: [],
  });

  const sparse = projectNoteAtlas({
    notebooks: [{ id: id(1), name: '' }],
    pages: [
      {
        id: id(20),
        notebookId: id(1),
        title: '',
        characters: 0,
        path: '/Projects/Notes/Root',
      },
    ],
    references: [],
  });
  assert.equal(sparse.regions[0].name, 'Notebook ' + id(1).slice(-7));
  assert.equal(sparse.settlements[0].title, 'Root');
  assert.equal(sparse.settlements[0].parentPageId, null);
  assert.equal(sparse.settlements[0].childCount, 0);
  assert.equal(sparse.settlements[0].depth, 0);
  assert.equal(sparse.settlements[0].age, 0);
  assert.equal(sparse.settlements[0].activity, 0);
  assert.equal(sparse.resources.length, 0);
});

test('command carries the semantic projection and keeps the atlas seed', () => {
  const atlas = sample();
  const command = toWorldMapCommand(atlas, { width: 480, height: 300 });
  const scale = worldScale(atlas);

  assert.equal(command.seed, atlasSeed(atlas));
  assert.equal(command.cityCount, scale.cityCount);
  assert.equal(command.townCount, scale.townCount);
  assert.equal(command.areaLabels, true);
  assert.equal(command.semantics?.settlements.length, scale.cityCount + scale.townCount);
});

test('a persistent seed keeps the terrain stable while note semantics evolve', () => {
  const base = sample();
  const changed: NoteAtlas = {
    ...base,
    pages: [
      ...base.pages,
      {
        id: id(99),
        notebookId: id(1),
        title: 'New Harbor',
        characters: 1400,
        tags: ['port'],
      },
    ],
    referenceCount: 12,
  };
  const seed = 0x12345678;
  const before = toWorldMapCommand(base, { width: 480, height: 300, seed });
  const after = toWorldMapCommand(changed, { width: 480, height: 300, seed });

  assert.equal(before.seed, seed);
  assert.equal(after.seed, seed);
  assert.notDeepEqual(before.semantics, after.semantics);
});

test('summary references drive ranking and seed without full edges', () => {
  const base = sample();
  const summary: NoteAtlas = {
    ...base,
    references: [],
    referenceCount: 9,
    pages: base.pages.map((page) => ({
      ...page,
      incomingReferences: page.id === id(10) ? 6 : page.id === id(12) ? 3 : 0,
    })),
  };
  const semantics = projectNoteAtlas(summary);

  assert.equal(semantics.settlements[0].pageId, id(10));
  assert.equal(semantics.settlements[0].incomingReferences, 6);
  assert.ok(semantics.routes.every((route) => route.kind === 'hierarchy'));

  const full: NoteAtlas = {
    ...base,
    references: Array.from({ length: 9 }, (_, index) => ({
      sourceId: id(100 + index),
      targetId: id(200 + index),
      count: 1,
    })),
  };
  assert.equal(atlasSeed(summary), atlasSeed(full));
});

test('guarantees a city for each notebook before filling remaining slots', () => {
  const atlas: NoteAtlas = {
    notebooks: [
      { id: id(1), name: 'Alpha' },
      { id: id(2), name: 'Beta' },
    ],
    pages: [
      { id: id(30), notebookId: id(1), title: 'Alpha One', characters: 10000 },
      { id: id(31), notebookId: id(1), title: 'Alpha Two', characters: 9000 },
      { id: id(32), notebookId: id(1), title: 'Alpha Three', characters: 8000 },
      { id: id(33), notebookId: id(2), title: 'Beta One', characters: 10 },
      { id: id(34), notebookId: id(2), title: 'Beta Two', characters: 5 },
      { id: id(35), notebookId: id(2), title: 'Beta Three', characters: 1 },
    ],
    references: [],
  };
  const semantics = projectNoteAtlas(atlas);
  const cities = semantics.settlements.filter((settlement) => settlement.tier === 'city');

  assert.ok(cities.some((settlement) => settlement.regionId === id(1)));
  assert.ok(cities.some((settlement) => settlement.regionId === id(2)));
});

test('projects a ten-thousand-page atlas deterministically', () => {
  const notebooks = Array.from({ length: 10 }, (_, index) => ({
    id: id(1000 + index),
    name: 'Book ' + index,
  }));
  const pages = Array.from({ length: 10_000 }, (_, index) => ({
    id: id(10_000 + index),
    notebookId: id(1000 + (index % notebooks.length)),
    title: 'Note ' + index,
    characters: index % 500,
  }));
  const atlas: NoteAtlas = { notebooks, pages, references: [] };

  const first = projectNoteAtlas(atlas);
  assert.equal(first.version, 1);
  assert.equal(first.regions.length, 10);
  assert.equal(first.settlements.length, 30);
  assert.deepEqual(projectNoteAtlas(atlas), first);
});

test('classifies common tags into landmark shapes', () => {
  assert.equal(classifySiteKind('port'), 'port');
  assert.equal(classifySiteKind('港口'), 'port');
  assert.equal(classifySiteKind('trade'), 'market');
  assert.equal(classifySiteKind('coast'), 'water');
  assert.equal(classifySiteKind('mountain'), 'mountain');
  assert.equal(classifySiteKind('library'), 'library');
  assert.equal(classifySiteKind('farm'), 'farm');
  assert.equal(classifySiteKind('something else'), 'mark');
});

test('a custom semantic profile changes region texture and landmark visuals', () => {
  const profile: SemanticProfile = {
    ...DEFAULT_SEMANTIC_PROFILE,
    rules: [
      {
        pattern: /volcano/i,
        category: 'mountain',
        site: 'mountain',
        terrain: 'mountain',
      },
      ...DEFAULT_SEMANTIC_PROFILE.rules,
    ],
    terrainOrder: ['mountain', 'forest', 'water', 'farm'],
  };
  const atlas: NoteAtlas = {
    notebooks: [{ id: id(1), name: 'Ash' }],
    pages: [
      {
        id: id(40),
        notebookId: id(1),
        title: 'Volcano',
        characters: 100,
        tags: ['volcano'],
      },
      {
        id: id(41),
        notebookId: id(1),
        title: 'Ash Field',
        characters: 80,
        tags: [],
      },
    ],
    references: [],
  };

  const semantics = projectNoteAtlas(atlas, { profile });
  assert.equal(semantics.regions[0].traits.mountain, 1);
  assert.equal(semantics.regions[0].texture?.kind, 'mountain');
  assert.equal(semantics.landmarks[0].kind, 'mountain');

  const command = toWorldMapCommand(atlas, { width: 320, height: 200, profile });
  const result = createWorldMapGenerator().generate({ ...command, resolution: 0.35 });
  assert.ok(result.draw.site.some((site) => site.kind === 'mountain'));
  assert.ok(result.map.terrainTextures.some((texture) => texture.kind === 'mountain'));
});

test('semantic titles and weights reach the generated map', () => {
  const command = toWorldMapCommand(sample(), { width: 480, height: 300 });
  const generator = createWorldMapGenerator();
  const result = generator.generate({ ...command, resolution: 0.2 });
  const cityTitles = new Set(
    command.semantics?.settlements
      .filter((settlement) => settlement.tier === 'city')
      .map((settlement) => settlement.title) ?? [],
  );

  assert.ok(result.map.cities.length > 0);
  for (const city of result.map.cities) assert.ok(cityTitles.has(city.name), city.name);
  assert.equal(result.map.cities[0].name, 'Harbor');
  assert.equal(result.map.cities[0].territoryName, 'Alpha');
  assert.equal(result.map.cities[0].pageId, id(10));
  assert.equal(result.map.cities[0].weight, 1);
  assert.ok(result.map.cities.every((city) => city.weight > 0 && city.weight <= 1));
  assert.ok(result.map.towns.every((town) => town.weight > 0 && town.weight <= 1));
  assert.ok(result.map.cities.some((city) => city.regionId === id(1)));
  assert.ok(result.map.cities.some((city) => city.regionId === id(2)));
  assert.ok(result.draw.city.every((city) => city.r > 0));
  assert.ok(new Set(result.draw.city.map((city) => city.r.toFixed(3))).size > 1);
  assert.ok(result.map.roads.length > 0);
  assert.ok(result.draw.road.length > 0);
  assert.ok(
    result.draw.road.every(
      (road) => road.points.length >= 2 && road.weight > 0 && road.weight <= 1,
    ),
  );
  assert.ok(result.draw.road.some((road) => road.direct));
  assert.ok(result.draw.road.some((road) => !road.direct));
  assert.ok(result.draw.road.some((road) => road.hierarchy));
  const regionOwners = new Set(
    [...(result.map.territory?.regionOwner ?? [])].filter((owner) => owner >= 0),
  );
  assert.ok(regionOwners.size >= 2);
  assert.ok(result.draw.region.length > 0);
  assert.ok(result.map.terrainTextures.length > 0);
  assert.ok(result.draw.texture.length > 0);
  const textureKinds = new Set(result.draw.texture.map((texture) => texture.kind));
  assert.ok(textureKinds.has('farm'));
  assert.ok(
    [...textureKinds].every((kind) => ['mountain', 'forest', 'water', 'farm'].includes(kind)),
  );
  assert.ok(result.map.sites.length >= 6);
  assert.ok(result.draw.site.length >= 6);
  const siteKinds = new Set(result.draw.site.map((site) => site.kind));
  assert.ok(siteKinds.has('port'));
  assert.ok(siteKinds.has('market'));
  assert.ok(siteKinds.has('water'));
  assert.ok(siteKinds.has('library'));
  assert.ok(siteKinds.has('resource'));
  assert.ok(
    result.draw.site.every((site) => site.x >= 0 && site.x <= 1 && site.y >= 0 && site.y <= 1),
  );
  assert.ok(result.svg.startsWith('<svg'));
  assert.match(result.svg, /<title>port<\/title>/);
  assert.match(result.svg, /<title>assets\/charter\.pdf<\/title>/);

  const fallback = generator.generate({ ...command, semantics: undefined, resolution: 0.2 });
  assert.ok(fallback.map.cities.every((city) => city.weight === 1));
  assert.ok(fallback.map.towns.every((town) => town.weight === 1));
  assert.equal(fallback.map.roads.length, 0);
  assert.equal(fallback.draw.road.length, 0);
  assert.equal(fallback.draw.region.length, 0);
  assert.equal(fallback.map.terrainTextures.length, 0);
  assert.equal(fallback.draw.texture.length, 0);
  assert.equal(fallback.map.sites.length, 0);
  assert.equal(fallback.draw.site.length, 0);
});

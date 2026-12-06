import test from 'node:test';
import assert from 'node:assert/strict';
import { toWorldMapCommand } from '../src/features/world/application/NoteAtlasMapper.js';
import { extractChronicleFacts } from '../src/features/world/application/chronicle/ExtractChronicleFacts.js';
import { renderWorldChronicle } from '../src/features/world/application/chronicle/RenderWorldChronicle.js';
import {
  parseChronicleConfig,
  type ChronicleConfig,
} from '../src/features/world/application/chronicle/ChronicleConfig.js';
import { DEFAULT_CHRONICLE_CONFIG } from '../src/features/world/application/chronicle/DefaultChronicleConfig.js';
import { parseChronicleFacts } from '../src/features/world/application/chronicle/ChronicleFacts.js';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.js';
import { MapCache } from '../src/features/world/application/cache/MapCache.js';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.js';

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');

function atlas(): NoteAtlas {
  return {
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
        notebookId: id(2),
        title: 'Farm',
        characters: 200,
        bodyBlocks: 4,
        tags: ['farm'],
        updated: '20260301000000',
      },
    ],
    references: [
      { sourceId: id(10), targetId: id(11), count: 2 },
      { sourceId: id(11), targetId: id(12), count: 1 },
    ],
    referenceCount: 3,
  };
}

function generated() {
  const command = toWorldMapCommand(atlas(), { width: 320, height: 200 });
  const result = createWorldMapGenerator().generate(command);
  const facts = extractChronicleFacts(result.map, command.semantics, {
    seed: command.seed,
    title: command.title,
  });
  return { command, result, facts };
}

test('chronicle config rejects unknown placeholders and duplicate atom ids', () => {
  const invalid = structuredClone(DEFAULT_CHRONICLE_CONFIG) as ChronicleConfig;
  invalid.atoms[0].text = '{unknownThing} 出现了。';
  assert.throws(() => parseChronicleConfig(invalid), /未知占位符/);

  const duplicate = structuredClone(DEFAULT_CHRONICLE_CONFIG) as ChronicleConfig;
  duplicate.atoms[1].id = duplicate.atoms[0].id;
  assert.throws(() => parseChronicleConfig(duplicate), /重复/);
});

test('chronicle facts keep semantic settlements ahead of generated towns', () => {
  const { facts } = generated();
  assert.deepEqual(
    facts.settlements.slice(0, 3).map((settlement) => settlement.name),
    ['Library', 'Farm', 'Harbor'],
  );
  assert.ok(facts.landforms.length > 0);
});

test('rendering is deterministic and leaves no unresolved placeholders', () => {
  const { facts } = generated();
  const first = renderWorldChronicle(facts, DEFAULT_CHRONICLE_CONFIG);
  const second = renderWorldChronicle(facts, DEFAULT_CHRONICLE_CONFIG);
  assert.deepEqual(first, second);
  assert.ok(first.summary.length > 0);
  assert.ok(first.paragraphs.length >= 2 && first.paragraphs.length <= 3);
  for (const paragraph of first.paragraphs) {
    assert.doesNotMatch(paragraph, /\{[A-Za-z][A-Za-z0-9]*\}/);
  }
  assert.match(first.paragraphs.join('\n'), /山|河|川|溪|江/);
});

test('cached chronicle facts are validated before use', () => {
  const { facts } = generated();
  assert.deepEqual(parseChronicleFacts(facts), facts);
  assert.equal(parseChronicleFacts({ ...facts, version: 2 }), undefined);
  assert.equal(
    parseChronicleFacts({ ...facts, settlements: [{ ...facts.settlements[0], activity: 'wild' }] }),
    undefined,
  );
});

test('map cache carries validated chronicle facts alongside the svg', async () => {
  const { facts } = generated();
  let stored: unknown;
  const cache = new MapCache(1000, {
    async read() {
      return stored;
    },
    async write(value) {
      stored = value;
    },
  });
  await cache.save('chronicle', '<svg></svg>', { draw: 4 }, 1000, undefined, facts);
  const restored = await new MapCache(1000, {
    async read() {
      return stored;
    },
    async write() {},
  }).load('chronicle', 1200);
  assert.deepEqual(restored?.chronicleFacts, facts);
});

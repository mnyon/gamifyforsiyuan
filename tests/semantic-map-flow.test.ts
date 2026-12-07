import test from 'node:test';
import assert from 'node:assert/strict';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.js';
import type { SemanticLayout } from '../src/features/world/application/semantics/layout/SemanticLayout.js';
import type { SemanticLayoutStore } from '../src/features/world/application/semantics/layout/SemanticLayoutRepository.js';
import { SemanticMapFlow } from '../src/presentation/map/SemanticMapFlow.js';

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');

function atlas(): NoteAtlas {
  return {
    notebooks: [
      { id: id(1), name: 'Work' },
      { id: id(2), name: 'Projects' },
    ],
    pages: Array.from({ length: 10 }, (_, index) => ({
      id: id(10 + index),
      notebookId: id(index % 2 === 0 ? 1 : 2),
      title: 'Page ' + (index + 1),
      characters: 200 + index * 20,
      tags: [index % 2 === 0 ? '港口' : '山地'],
    })),
    references: [
      { sourceId: id(10), targetId: id(11), count: 4 },
      { sourceId: id(12), targetId: id(13), count: 3 },
    ],
    referenceCount: 2,
    regionReferences: [{ sourceNotebookId: id(1), targetNotebookId: id(2), count: 2 }],
  };
}

test('semantic map flow persists a layout and applies it to the command', async () => {
  let stored: SemanticLayout | undefined;
  let writes = 0;
  const store: SemanticLayoutStore = {
    async read() {
      return stored;
    },
    async write(layout) {
      stored = layout;
      writes++;
    },
  };
  const flow = new SemanticMapFlow(store);
  assert.deepEqual(await flow.cacheOptions(), {
    mode: 'semantic',
    layoutDigest: 'semantic:new',
  });

  const preparation = await flow.prepare(atlas());
  assert.ok(preparation);
  assert.ok(stored);
  assert.equal(preparation.signature, 'semantic:' + stored.graphDigest);
  assert.deepEqual(await flow.cacheOptions(), {
    mode: 'semantic',
    layoutDigest: preparation.signature,
  });

  const command = flow.apply({ seed: 1, resolution: 0.3, width: 320, height: 200 }, preparation);
  assert.deepEqual(command.layout, stored);
  assert.equal(command.terrainConstraints?.settlements.length, stored.settlements.length);

  const ephemeral = await flow.prepare(atlas(), { persist: false });
  assert.ok(ephemeral);
  assert.equal(ephemeral.signature, preparation.signature);
  assert.equal(writes, 1);
});

test('semantic map flow can be switched back to Seed-first from the console', async () => {
  const flow = new SemanticMapFlow();
  flow.setEnabled(false);
  assert.equal(flow.mode, 'seed');
  assert.deepEqual(await flow.cacheOptions(), { mode: 'seed', layoutDigest: 'seed' });
  assert.equal(await flow.prepare(atlas()), undefined);
  const command = flow.apply({ seed: 1, resolution: 0.3, width: 320, height: 200 }, undefined);
  assert.equal(command.layout, undefined);
  assert.equal(command.terrainConstraints, undefined);
});

test('semantic map flow still computes a deterministic layout without storage', async () => {
  const flow = new SemanticMapFlow();
  const preparation = await flow.prepare(atlas());
  assert.ok(preparation);
  assert.equal(preparation.signature, 'semantic:no-store');
  assert.ok(preparation.layout.regions.length > 0);
});

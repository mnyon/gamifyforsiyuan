import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  collectSiYuan,
  readSiYuanBacklinkCounts,
  readSiYuanDocReferenceCount,
} from '../dev/note-world/collector/siyuan.js';
import { indexPageReferences } from '../dev/note-world/collector/references.js';
import { generateWorld, toWorldInput } from '../dev/note-world/index.js';
import { createVoxelScenePlan } from '../dev/note-world/presentation/voxel-scene-plan.js';
import { build } from 'esbuild';

const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE blocks (id TEXT PRIMARY KEY, box TEXT, content TEXT, type TEXT, root_id TEXT,
    hpath TEXT NOT NULL DEFAULT '/fixture', path TEXT, created TEXT DEFAULT '20260101000000',
    updated TEXT DEFAULT '20260201000000');
  CREATE TABLE refs (root_id TEXT, def_block_id TEXT);
  CREATE TABLE spans (root_id TEXT, box TEXT, content TEXT, type TEXT);
  CREATE TABLE assets (root_id TEXT, box TEXT, path TEXT);
`);
const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');
const notebooks = [
  { id: id(1), name: 'North', closed: false },
  { id: id(2), name: 'South', closed: false },
  { id: id(3), name: 'Closed', closed: true },
];
const block = db.prepare('INSERT INTO blocks (id,box,content,type,root_id) VALUES (?, ?, ?, ?, ?)');
const ref = db.prepare('INSERT INTO refs VALUES (?, ?)');
for (let n = 0; n < 300; n++) {
  const book = notebooks[n % 2].id;
  block.run(id(100 + n), book, 'Page ' + n, 'd', id(100 + n));
  block.run(id(1000 + n), book, 'Body', 'p', id(100 + n));
}
block.run(id(4), notebooks[2].id, 'Hidden', 'd', id(4));
db.prepare('DELETE FROM blocks WHERE id = ?').run(id(1004));
const pathFor = db.prepare('UPDATE blocks SET path = ? WHERE id = ?');
pathFor.run('/' + id(100) + '.sy', id(100));
pathFor.run('/' + id(100) + '/' + id(102) + '.sy', id(102));
const span = db.prepare('INSERT INTO spans VALUES (?, ?, ?, ?)');
span.run(id(100), notebooks[0].id, 'writing', 'tag');
span.run(id(100), notebooks[0].id, 'writing', 'textmark strong tag');
span.run(id(100), notebooks[0].id, 'draft', 'textmark tag');
span.run(id(100), notebooks[0].id, 'ignored', 'textmark tagged');
span.run(id(4), notebooks[2].id, 'closed', 'textmark tag');
const asset = db.prepare('INSERT INTO assets VALUES (?, ?, ?)');
asset.run(id(100), notebooks[0].id, 'assets/map.png');
asset.run(id(100), notebooks[0].id, 'assets/map.png');
asset.run(id(100), notebooks[0].id, 'assets/guide.pdf');
asset.run(id(4), notebooks[2].id, 'assets/closed.pdf');
for (let n = 1; n < 300; n += 2) {
  ref.run(id(100), id(1000 + n));
  ref.run(id(102), id(100 + n));
}
ref.run(id(100), id(1001));
ref.run(id(100), id(4));
ref.run(id(100), id(1000));
ref.run(id(101), id(100));
ref.run(id(100), id(9999));

const snapshot = await collectSiYuan(async (path, body) => {
  if (path === '/api/notebook/lsNotebooks') return { notebooks };
  assert.equal(path, '/api/query/sql');
  const { stmt, mode } = body as { stmt: string; mode: string };
  assert.equal(mode, 'readonly');
  return db.prepare(stmt).all();
});
db.close();
assert.equal(snapshot.notebooks.length, 2);
assert.equal(snapshot.pages.length, 300);
assert.equal(snapshot.pages[0].characters, 10);
assert.equal(snapshot.pages[0].path, '/fixture');
assert.equal(snapshot.pages[0].created, '20260101000000');
assert.equal(snapshot.pages[0].updated, '20260201000000');
assert.equal(snapshot.pages[0].bodyBlocks, 1);
assert.deepEqual(snapshot.pages[0].blockCounts, { p: 1 });
assert.equal(snapshot.pages[0].parentPageId, null);
assert.equal(snapshot.pages[1].parentPageId, undefined);
assert.equal(snapshot.pages[2].parentPageId, id(100));
assert.deepEqual(snapshot.pages[0].tags, ['draft', 'writing']);
assert.deepEqual(snapshot.pages[0].assets, [
  { path: 'assets/guide.pdf', count: 1 },
  { path: 'assets/map.png', count: 2 },
]);
assert.deepEqual(snapshot.pages[1].tags, []);
assert.deepEqual(snapshot.pages[1].assets, []);
assert.equal(snapshot.pages[4].bodyBlocks, 0);
assert.deepEqual(snapshot.pages[4].blockCounts, {});
assert.equal(snapshot.references.length, 301);
assert.deepEqual(snapshot.references[0], {
  sourceId: id(100),
  targetId: id(101),
  count: 2,
  directCount: 0,
});

const referenceIndex = indexPageReferences(snapshot);
const referenced = referenceIndex.get(id(101))!;
assert.deepEqual(
  referenced.incoming.map(({ sourceId }) => sourceId),
  [id(100), id(102)],
);
assert.equal(referenced.incomingOccurrences, 3);
assert.equal(referenced.incomingPages, 2);
assert.equal(referenced.directIncomingOccurrences, 1);
assert.equal(referenced.outgoingOccurrences, 1);
assert.equal(referenced.outgoingPages, 1);
assert.deepEqual(referenced.mutualPageIds, [id(100)]);
assert.equal(referenceIndex.get(id(104))?.incomingOccurrences, 0);
assert.equal(referenceIndex.has(id(4)), false);
const legacyIndex = indexPageReferences({
  ...snapshot,
  references: snapshot.references.map(({ sourceId, targetId, count }) => ({
    sourceId,
    targetId,
    count,
  })),
});
assert.equal(legacyIndex.get(id(101))?.incomingOccurrences, 3);
assert.equal(legacyIndex.get(id(101))?.directIncomingOccurrences, null);

assert.equal(
  await readSiYuanDocReferenceCount(
    async (path, body) => {
      assert.equal(path, '/api/block/getDocInfo');
      assert.deepEqual(body, { id: id(101), notebook: id(2) });
      return { refCount: 1 };
    },
    id(101),
    id(2),
  ),
  1,
);
assert.deepEqual(
  await readSiYuanBacklinkCounts(async (path, body) => {
    assert.equal(path, '/api/ref/getBacklink2');
    assert.deepEqual(body, {
      id: id(101),
      k: '',
      mk: '',
      containChildren: true,
      includeBacklinks: true,
      includeMentions: false,
    });
    return { linkRefsCount: 3, mentionsCount: 17 };
  }, id(101)),
  { backlinkCount: 3, mentionCount: null },
);
assert.deepEqual(
  await readSiYuanBacklinkCounts(async () => ({ linkRefsCount: 1, mentionsCount: 17 }), id(101), {
    containChildren: false,
    includeMentions: true,
  }),
  { backlinkCount: 1, mentionCount: 17 },
);
await assert.rejects(
  readSiYuanDocReferenceCount(async () => ({}), id(101)),
  /Invalid SiYuan count/,
);

const input = toWorldInput(snapshot);
const world = generateWorld(input);
assert.equal(world.notes.length, 300);
assert.equal(world.cities.length, 2);
assert.deepEqual(structuredClone(world), world);
assert.equal('features' in world, false);
assert.equal('tracks' in world.terrain, false);
assert.equal(world.citations.length, snapshot.references.length);
assert(world.notes.every(({ onLand }) => onLand));
const scene = createVoxelScenePlan(world);
assert(scene.features.length > 0);
assert(scene.terrain.tracks.some(Boolean));
const first = world.notes.find(({ note }) => note.id === id(100))!;
const { size, cellSize, extent } = scene.terrain;
const cell = (coordinate: number) => Math.floor((coordinate + extent / 2) / cellSize);
assert.equal(scene.terrain.tracks[cell(first.z) * size + cell(first.x)], 1);
assert.equal('tracks' in world.terrain, false);
assert.deepEqual(generateWorld(input).notes, world.notes);
const core = await build({
  entryPoints: ['dev/note-world/application/generate-world.ts'],
  bundle: true,
  write: false,
  platform: 'neutral',
  metafile: true,
});
for (const input of Object.keys(core.metafile.inputs))
  assert.match(input, /^dev\/note-world\/(application|domain)\//);
const renderer = await build({
  entryPoints: ['dev/note-world/presentation/voxel-renderer.ts'],
  bundle: true,
  write: false,
  external: ['three', 'three/addons/controls/OrbitControls.js'],
  metafile: true,
});
for (const input of Object.keys(renderer.metafile.inputs))
  assert.match(input, /^dev\/note-world\/(presentation|domain)\//);
assert.equal(
  generateWorld(toWorldInput({ notebooks: [], pages: [], references: [] })).notes.length,
  0,
);
console.log(
  'NoteWorld SQL pagination, reference counts, native API adapters, placement, and routes passed',
);

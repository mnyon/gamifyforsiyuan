import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  collectNoteAtlas,
  readNoteAtlasFingerprint,
  readNoteLinksBetween,
} from '../src/features/world/adapters/siyuan/NoteAtlasCollector.js';
import { projectNoteAtlas } from '../src/features/world/application/semantics/ProjectNoteAtlas.js';
import { toWorldMapCommand } from '../src/features/world/application/NoteAtlasMapper.js';
import { buildSemanticWorldGraph } from '../src/features/world/application/semantics/graph/BuildSemanticWorldGraph.js';
import { DeterministicSemanticLayoutPlanner } from '../src/features/world/adapters/layout/DeterministicSemanticLayoutPlanner.js';
import { buildSemanticTerrainConstraints } from '../src/features/world/application/terrain/BuildSemanticTerrainConstraints.js';
import { createWorldMapGenerator } from '../src/features/world/createWorldMapGenerator.js';

const pageArg = process.argv.find((arg) => arg.startsWith('--pages='))?.split('=')[1];
const pageCount = Math.max(100, Math.min(20_000, Number(pageArg) || 5_000));
const enforce = process.argv.includes('--assert');
const notebookCount = 4;
const refsPerPage = 25;

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');
const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE blocks (id TEXT PRIMARY KEY, box TEXT, content TEXT, type TEXT, root_id TEXT,
    hpath TEXT, path TEXT, created TEXT, updated TEXT);
  CREATE TABLE refs (root_id TEXT, def_block_id TEXT);
  CREATE TABLE spans (root_id TEXT, box TEXT, content TEXT, type TEXT);
  CREATE TABLE assets (root_id TEXT, box TEXT, path TEXT);
`);

const insertBlock = db.prepare('INSERT INTO blocks VALUES (?,?,?,?,?,?,?,?,?)');
db.exec('BEGIN');
for (let index = 0; index < pageCount; index++) {
  const page = id(index + 1);
  const notebook = id(900_000 + (index % notebookCount));
  insertBlock.run(
    page,
    notebook,
    'Page ' + index,
    'd',
    page,
    '/Page ' + index,
    '/' + page + '.sy',
    '20260101000000',
    '20260201000000',
  );
  for (let block = 0; block < 5; block++) {
    insertBlock.run(
      id(1_000_000 + index * 5 + block),
      notebook,
      'Body',
      'p',
      page,
      '/Page ' + index,
      null,
      '20260101000000',
      '20260201000000',
    );
  }
}
db.exec('COMMIT');

const insertRef = db.prepare('INSERT INTO refs VALUES (?,?)');
let edgeRows = 0;
db.exec('BEGIN');
for (let index = 0; index < pageCount; index++) {
  const seen = new Set<number>();
  for (let k = 0; k < refsPerPage; k++) {
    const target = (index * 31 + k * 17 + 3) % pageCount;
    if (target === index || seen.has(target)) continue;
    seen.add(target);
    insertRef.run(id(index + 1), id(1_000_000 + target * 5));
    edgeRows++;
  }
}
db.exec('COMMIT');
db.exec(`
  CREATE INDEX ib_root ON blocks(root_id);
  CREATE INDEX ib_box ON blocks(box);
  CREATE INDEX ib_type ON blocks(type);
  CREATE INDEX ir_root ON refs(root_id);
  CREATE INDEX ir_def ON refs(def_block_id);
  CREATE INDEX is_root ON spans(root_id);
  CREATE INDEX ia_root ON assets(root_id);
`);

const post = async (path: string, body: object) => {
  if (path === '/api/notebook/lsNotebooks') {
    return {
      notebooks: Array.from({ length: notebookCount }, (_, index) => ({
        id: id(900_000 + index),
        name: 'book' + index,
        closed: false,
      })),
    };
  }
  return db.prepare((body as { stmt: string }).stmt).all();
};

const measure = async <T>(work: () => Promise<T> | T): Promise<[T, number]> => {
  const started = performance.now();
  const value = await work();
  return [value, performance.now() - started];
};

const [fingerprint, fingerprintMs] = await measure(() => readNoteAtlasFingerprint(post));
const [atlas, collectMs] = await measure(() => collectNoteAtlas(post, { references: 'summary' }));
const [semantics, projectMs] = await measure(() => projectNoteAtlas(atlas));
const selected = semantics.settlements.map((settlement) => settlement.pageId);
const [references, edgeMs] = await measure(() =>
  readNoteLinksBetween(
    post,
    atlas.notebooks.map((notebook) => notebook.id),
    selected,
  ),
);
const command = toWorldMapCommand({ ...atlas, references }, { width: 640, height: 400 });
const generator = createWorldMapGenerator();
const [result, generateMs] = await measure(() => generator.generate(command));
const [semanticGraph, graphMs] = await measure(() =>
  buildSemanticWorldGraph({ ...atlas, references }),
);
const [layout, layoutMs] = await measure(() =>
  new DeterministicSemanticLayoutPlanner().compute(semanticGraph),
);
const [terrainConstraints, constraintsMs] = await measure(() =>
  buildSemanticTerrainConstraints(semanticGraph, layout),
);
const [semanticResult, semanticGenerateMs] = await measure(() =>
  generator.generate({ ...command, layout, terrainConstraints }),
);
db.close();

console.log(
  [
    `pages=${pageCount}`,
    `refRows=${edgeRows}`,
    `pairs=${atlas.referenceCount}`,
    `selected=${selected.length}`,
    `selectedEdges=${references.length}`,
  ].join(' '),
);
console.log(
  [
    `fingerprint=${fingerprintMs.toFixed(0)}ms`,
    `collect=${collectMs.toFixed(0)}ms`,
    `project=${projectMs.toFixed(0)}ms`,
    `edges=${edgeMs.toFixed(0)}ms`,
    `generate=${generateMs.toFixed(0)}ms`,
    `svg=${Math.round(result.svg.length / 1024)}KB`,
    `semanticGraph=${graphMs.toFixed(0)}ms`,
    `semanticLayout=${layoutMs.toFixed(0)}ms`,
    `semanticConstraints=${constraintsMs.toFixed(0)}ms`,
    `semanticGenerate=${semanticGenerateMs.toFixed(0)}ms`,
    `semanticSvg=${Math.round(semanticResult.svg.length / 1024)}KB`,
  ].join(' '),
);
console.log(
  'timings',
  Object.entries(result.timings)
    .map(([stage, ms]) => `${stage}:${Math.round(ms)}ms`)
    .join(' '),
);

if (enforce) {
  assert.ok(fingerprintMs < 3_000, `atlas fingerprint took ${fingerprintMs.toFixed(0)}ms`);
  assert.equal(fingerprint.pageCount, atlas.pages.length);
  assert.equal(fingerprint.referenceCount, atlas.referenceCount);
  assert.ok(collectMs < 10_000, `summary collection took ${collectMs.toFixed(0)}ms`);
  assert.ok(edgeMs < 2_000, `selected edge query took ${edgeMs.toFixed(0)}ms`);
  assert.ok(generateMs < 10_000, `generation took ${generateMs.toFixed(0)}ms`);
  assert.ok(graphMs < 2_000, `semantic graph took ${graphMs.toFixed(0)}ms`);
  assert.ok(layoutMs < 500, `semantic layout took ${layoutMs.toFixed(0)}ms`);
  assert.ok(constraintsMs < 200, `terrain constraints took ${constraintsMs.toFixed(0)}ms`);
  assert.ok(
    semanticGenerateMs < 10_000,
    `semantic generation took ${semanticGenerateMs.toFixed(0)}ms`,
  );
  assert.equal(atlas.references.length, 0);
  assert.ok((atlas.referenceCount ?? 0) > 0);
  assert.ok(atlas.pages.every((page) => page.incomingReferences !== undefined));
}

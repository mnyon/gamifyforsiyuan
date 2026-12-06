import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  collectNoteAtlas,
  readNoteAtlasFingerprint,
  readNoteLinksBetween,
  type SiYuanPost,
} from '../src/features/world/adapters/siyuan/NoteAtlasCollector.js';
import { atlasSeed } from '../src/features/world/application/NoteAtlasMapper.js';

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE blocks (id TEXT PRIMARY KEY, box TEXT, content TEXT, type TEXT, root_id TEXT,
      hpath TEXT, path TEXT, created TEXT, updated TEXT);
    CREATE TABLE refs (root_id TEXT, def_block_id TEXT);
    CREATE TABLE spans (root_id TEXT, box TEXT, content TEXT, type TEXT);
    CREATE TABLE assets (root_id TEXT, box TEXT, path TEXT);
  `);
  const block = db.prepare('INSERT INTO blocks VALUES (?,?,?,?,?,?,?,?,?)');
  for (let n = 1; n <= 4; n++) {
    const notebook = id(n % 2 === 0 ? 102 : 101);
    block.run(
      id(n),
      notebook,
      'Page ' + n,
      'd',
      id(n),
      '/Page ' + n,
      '/' + id(n) + '.sy',
      '20260101000000',
      '20260201000000',
    );
    block.run(id(1000 + n), notebook, 'Body', 'p', id(n), '/Page ' + n, null, null, null);
  }
  const ref = db.prepare('INSERT INTO refs VALUES (?,?)');
  ref.run(id(1), id(1002));
  ref.run(id(1), id(1002));
  ref.run(id(1), id(1002));
  ref.run(id(1), id(2));
  ref.run(id(2), id(1001));
  ref.run(id(2), id(1001));
  ref.run(id(3), id(1001));
  ref.run(id(4), id(3));
  ref.run(id(1), id(1003));
  ref.run(id(1), id(1003));
  ref.run(id(1), id(1003));
  ref.run(id(1), id(1003));
  ref.run(id(4), id(1002));
  ref.run(id(4), id(1002));
  ref.run(id(4), id(1002));
  ref.run(id(4), id(1002));
  ref.run(id(4), id(1002));

  const post: SiYuanPost = async (path, body) => {
    if (path === '/api/notebook/lsNotebooks') {
      return {
        notebooks: [
          { id: id(101), name: 'Alpha', closed: false },
          { id: id(102), name: 'Beta', closed: false },
        ],
      };
    }
    return db.prepare((body as { stmt: string }).stmt).all();
  };
  return { db, post };
}

test('summary collection keeps page ranks and counts without materialising edges', async () => {
  const { db, post } = fixture();
  try {
    const atlas = await collectNoteAtlas(post, { references: 'summary' });
    assert.equal(atlas.pages.length, 4);
    assert.equal(atlas.references.length, 0);
    assert.equal(atlas.referenceCount, 6);
    assert.deepEqual(atlas.regionReferences, [
      { sourceNotebookId: id(101), targetNotebookId: id(102), count: 1 },
      { sourceNotebookId: id(102), targetNotebookId: id(101), count: 2 },
    ]);
    assert.equal(atlas.pages.find((page) => page.id === id(1))?.incomingReferences, 3);
    assert.equal(atlas.pages.find((page) => page.id === id(2))?.incomingReferences, 9);
    assert.equal(atlas.pages.find((page) => page.id === id(3))?.incomingReferences, 5);
    assert.equal(atlas.pages.find((page) => page.id === id(4))?.incomingReferences, 0);
    assert.equal(
      atlasSeed(atlas),
      atlasSeed({
        ...atlas,
        referenceCount: undefined,
        references: Array.from({ length: 6 }, (_, index) => ({
          sourceId: id(10 + index),
          targetId: id(20 + index),
          count: 1,
        })),
      }),
    );
  } finally {
    db.close();
  }
});

test('selected-page edge query returns only routes among chosen settlements', async () => {
  const { db, post } = fixture();
  try {
    const references = await readNoteLinksBetween(post, [id(101), id(102)], [id(1), id(2), id(3)]);
    assert.deepEqual(references, [
      { sourceId: id(1), targetId: id(2), count: 4, directCount: 1 },
      { sourceId: id(1), targetId: id(3), count: 4, directCount: 0 },
      { sourceId: id(2), targetId: id(1), count: 2, directCount: 0 },
      { sourceId: id(3), targetId: id(1), count: 1, directCount: 0 },
    ]);
  } finally {
    db.close();
  }
});

test('selected-page edge query keeps routes that cross source batches', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      CREATE TABLE blocks (id TEXT PRIMARY KEY, box TEXT, content TEXT, type TEXT, root_id TEXT,
        hpath TEXT, path TEXT, created TEXT, updated TEXT);
      CREATE TABLE refs (root_id TEXT, def_block_id TEXT);
    `);
    const block = db.prepare('INSERT INTO blocks VALUES (?,?,?,?,?,?,?,?,?)');
    const pages: string[] = [];
    for (let n = 1; n <= 260; n++) {
      const page = id(n);
      pages.push(page);
      block.run(
        page,
        id(101),
        'Page ' + n,
        'd',
        page,
        '/Page ' + n,
        '/' + page + '.sy',
        null,
        null,
      );
      block.run(id(1000 + n), id(101), 'Body', 'p', page, '/Page ' + n, null, null, null);
    }
    db.prepare('INSERT INTO refs VALUES (?,?)').run(id(1), id(1000 + 260));
    const post: SiYuanPost = async (path, body) => {
      if (path === '/api/notebook/lsNotebooks') return { notebooks: [] };
      return db.prepare((body as { stmt: string }).stmt).all();
    };

    assert.deepEqual(await readNoteLinksBetween(post, [id(101)], pages), [
      { sourceId: id(1), targetId: id(260), count: 1, directCount: 0 },
    ]);
  } finally {
    db.close();
  }
});

test('atlas fingerprint detects changed notes and is stable when unchanged', async () => {
  const { db, post } = fixture();
  try {
    const first = await readNoteAtlasFingerprint(post);
    const unchanged = await readNoteAtlasFingerprint(post);
    assert.deepEqual(unchanged, first);
    assert.equal(first.pageCount, 4);
    assert.equal(first.referenceCount, 6);

    db.prepare(
      "UPDATE blocks SET content='Page 1 renamed', updated='20260301000000' WHERE id=?",
    ).run(id(1));
    const changed = await readNoteAtlasFingerprint(post);
    assert.equal(changed.pageCount, 4);
    assert.equal(changed.referenceCount, 6);
    assert.notEqual(changed.digest, first.digest);
  } finally {
    db.close();
  }
});

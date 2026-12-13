import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  readIncomingCounts,
  readNoteLinksBetween,
  readReferenceSummary,
  type SiYuanPost,
} from '../src/features/world/adapters/siyuan/NoteAtlasCollector.js';

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');
const notebook = id(900);

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE blocks (id TEXT PRIMARY KEY, box TEXT, content TEXT, type TEXT, root_id TEXT,
      hpath TEXT, path TEXT, created TEXT, updated TEXT);
    CREATE TABLE refs (root_id TEXT, def_block_id TEXT);
  `);
  const block = db.prepare('INSERT INTO blocks VALUES (?,?,?,?,?,?,?,?,?)');
  for (let n = 1; n <= 100; n++) {
    const page = id(n);
    block.run(page, notebook, 'Page ' + n, 'd', page, '/Page ' + n, '/' + page + '.sy', null, null);
    block.run(id(1000 + n), notebook, 'Body', 'p', page, '/Page ' + n, null, null, null);
  }
  const source = id(500);
  block.run(source, notebook, 'Source', 'd', source, '/Source', '/' + source + '.sy', null, null);
  const ref = db.prepare('INSERT INTO refs VALUES (?,?)');
  for (let n = 1; n <= 100; n++) ref.run(source, id(1000 + n));
  for (let from = 1; from <= 10; from++) {
    for (let to = 1; to <= 10; to++) ref.run(id(from), id(1000 + to));
  }
  const statements: string[] = [];
  const post: SiYuanPost = async (path, body) => {
    if (path === '/api/notebook/lsNotebooks') {
      return { notebooks: [{ id: notebook, name: 'Book', closed: false }] };
    }
    const stmt = (body as { stmt: string }).stmt;
    statements.push(stmt);
    const rows = db.prepare(stmt).all();
    // SiYuan caps an explicit query without LIMIT at 64 rows.
    return /\blimit\b/i.test(stmt) ? rows : rows.slice(0, 64);
  };
  return { db, post, statements };
}

test('summary reads request more than the kernel default row limit', async () => {
  const { db, post, statements } = fixture();
  try {
    const incoming = await readIncomingCounts(post, [notebook]);
    assert.equal(incoming.size, 100);

    const summary = await readReferenceSummary(post, [notebook]);
    assert.equal(summary.referenceCount, 190);

    const selected = Array.from({ length: 10 }, (_, index) => id(index + 1));
    const edges = await readNoteLinksBetween(post, [notebook], selected);
    assert.equal(edges.length, 90);

    const limited = statements.filter(
      (stmt) =>
        stmt.includes('pairs.source_box') ||
        stmt.includes('SELECT t.root_id AS id,COUNT(*) AS total') ||
        stmt.includes('SELECT r.root_id AS source'),
    );
    assert.ok(limited.length >= 3);
    assert.ok(limited.every((stmt) => /LIMIT \d+/.test(stmt)));
  } finally {
    db.close();
  }
});

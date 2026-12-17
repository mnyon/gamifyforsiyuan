import test from 'node:test';
import assert from 'node:assert/strict';
import { SiYuanReadingSignalReader } from '../src/adapters/siyuan/SiYuanReadingSignalReader.js';
import { isStrongEmotionalSignal } from '../src/features/story/domain/ReadingSignal.js';

const pageId = '20260101000000-abcdefg';

function client() {
  const statements: string[] = [];
  return {
    statements,
    async post<T>(_path: string, body: object): Promise<T> {
      const stmt = String((body as { stmt?: unknown }).stmt ?? '');
      statements.push(stmt);
      if (stmt.includes("FROM blocks WHERE type='d'"))
        return [
          {
            id: pageId,
            title: '夜记',
            path: '/Notes/夜记',
            updated: '20260101000000',
          },
        ] as T;
      if (stmt.includes("SUM(CASE WHEN type='h'"))
        return [
          {
            id: pageId,
            block_count: 120,
            characters: 3000,
            heading_count: 0,
            table_count: 1,
          },
        ] as T;
      if (stmt.includes('FROM assets')) return [{ id: pageId, image_count: 2 }] as T;
      if (stmt.includes('substr(content,1,20000)'))
        return [{ id: pageId, text: '今天只剩下绝望、痛苦和焦虑。' }] as T;
      throw new Error('Unexpected reading signal SQL: ' + stmt);
    },
  };
}

test('SiYuan reading signal reader computes bounded structural and emotional signals', async () => {
  const fake = client();
  const reader = new SiYuanReadingSignalReader(fake);
  const signals = await reader.read([pageId]);
  assert.equal(signals.length, 1);
  const signal = signals[0];
  assert.equal(signal.pageId, pageId);
  assert.equal(signal.path, '/Notes/夜记');
  assert.equal(signal.blockCount, 120);
  assert.equal(signal.headingCount, 0);
  assert.equal(signal.tableCount, 1);
  assert.equal(signal.imageCount, 2);
  assert.equal(signal.characters, 3000);
  assert.equal(signal.emotionTerms, 3);
  assert.equal(signal.emotionHits, 3);
  assert.equal(isStrongEmotionalSignal(signal), true);
  assert.ok(fake.statements.every((stmt) => !stmt.includes('LIMIT 120')));
  assert.ok(fake.statements.every((stmt) => stmt.includes(pageId)));
});

test('SiYuan reading signal reader rejects invalid page identifiers before querying', async () => {
  const fake = client();
  const reader = new SiYuanReadingSignalReader(fake);
  await assert.rejects(reader.read(["page'; DROP TABLE blocks; --"]), /无效页面 ID/);
  assert.deepEqual(fake.statements, []);
});

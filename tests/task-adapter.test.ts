import test from 'node:test';
import assert from 'node:assert/strict';
import { SiYuanKernelClient } from '../src/adapters/siyuan/SiYuanKernelClient.js';
import { SiYuanTaskAdapter } from '../src/adapters/siyuan/SiYuanTaskAdapter.js';

function response(data: unknown, code = 0, msg = ''): Response {
  return new Response(JSON.stringify({ code, msg, data }), { status: 200 });
}

test('Task adapter converts read-side block rows into neutral todo items', async () => {
  let request: { url: string; body: string } | undefined;
  const adapter = new SiYuanTaskAdapter(
    new SiYuanKernelClient(async (url, init) => {
      request = { url: String(url), body: String(init?.body) };
      return response([
        {
          id: '20261101000000-aaaaaaa',
          parent_id: 'parent',
          root_id: 'page',
          type: 'i',
          subtype: 't',
          markdown: '* [X] finish the old note',
          content: 'finish the old note',
          created: '20260101000000',
          updated: '20261101000000',
        },
      ]);
    }),
  );
  const todos = await adapter.findTodos({ pageId: 'page', status: 'done', limit: 3 });
  assert.equal(todos[0].status, 'done');
  assert.equal(todos[0].text, 'finish the old note');
  assert.match(request!.body, /mode":"readonly/);
  assert.match(request!.body, /root_id = 'page'/);
  assert.match(request!.body, /LIMIT 1000/);
});

test('Todo status filtering continues after a full page of ineligible rows', async () => {
  const offsets: number[] = [];
  const adapter = new SiYuanTaskAdapter(
    new SiYuanKernelClient(async (_url, init) => {
      const { stmt } = JSON.parse(String(init?.body)) as { stmt: string };
      const offset = Number(stmt.match(/OFFSET (\d+)/)?.[1]);
      offsets.push(offset);
      return response(
        offset === 0
          ? Array.from({ length: 1000 }, (_, index) => ({
              id: String(index),
              markdown: '* [x] done',
            }))
          : [{ id: 'open', markdown: '* [ ] open' }],
      );
    }),
  );
  assert.deepEqual(
    (await adapter.findTodos({ order: 'oldest', status: 'open', limit: 1 })).map(({ id }) => id),
    ['open'],
  );
  assert.deepEqual(offsets, [0, 1000]);
});

test('Task adapter routes mutations through block APIs instead of SQL writes', async () => {
  const calls: Array<{ url: string; body: string }> = [];
  const adapter = new SiYuanTaskAdapter(
    new SiYuanKernelClient(async (url, init) => {
      const call = { url: String(url), body: String(init?.body) };
      calls.push(call);
      if (call.url.endsWith('appendBlock'))
        return response([{ doOperations: [{ id: 'new-block' }] }]);
      return response(null);
    }),
  );
  await adapter.updateBlock({ id: 'block', markdown: 'new text' });
  assert.equal(
    await adapter.insertBlock({ markdown: 'child', parentId: 'page', position: 'append' }),
    'new-block',
  );
  await adapter.deleteBlock('block');
  await adapter.setBlockAttrs('block', { 'custom-task': 'one' });
  assert.deepEqual(
    calls.map((call) => call.url),
    [
      '/api/block/updateBlock',
      '/api/block/appendBlock',
      '/api/block/deleteBlock',
      '/api/attr/setBlockAttrs',
    ],
  );
  assert.ok(calls.every((call) => !call.body.includes('UPDATE blocks')));
});

test('Task adapter validates query time and insertion anchors before HTTP', async () => {
  let calls = 0;
  const adapter = new SiYuanTaskAdapter(
    new SiYuanKernelClient(async () => {
      calls++;
      return response([]);
    }),
  );
  await assert.rejects(adapter.findTodos({ createdBefore: 'yesterday' }), /创建时间上限/);
  await assert.rejects(adapter.insertBlock({ markdown: 'orphan' }), /parentId 或 previousId/);
  await assert.rejects(
    adapter.insertBlock({ markdown: 'child', previousId: 'sibling', position: 'append' }),
    /需要 parentId/,
  );
  assert.equal(calls, 0);
});

test('Task adapter discovers old pages and recently updated blocks without leaking SQL', async () => {
  const statements: string[] = [];
  const adapter = new SiYuanTaskAdapter(
    new SiYuanKernelClient(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { stmt: string };
      statements.push(body.stmt);
      if (body.stmt.includes("type = 'd'"))
        return response([{ id: 'page', content: 'Page title', hpath: '/Page title', box: 'book' }]);
      return response([
        {
          id: 'block',
          parent_id: 'page',
          root_id: 'page',
          type: 'p',
          subtype: '',
          markdown: 'text',
          content: 'text',
          created: '20260101000000',
          updated: '20261101000000',
        },
      ]);
    }),
  );
  const pages = await adapter.findPages({ order: 'oldest', limit: 2 });
  const blocks = await adapter.findBlocks({ order: 'recently-updated', pageId: 'page' });
  assert.equal(pages[0].title, 'Page title');
  assert.equal(blocks[0].id, 'block');
  assert.match(statements[0], /ORDER BY created ASC, id ASC/);
  assert.match(statements[1], /root_id = 'page'/);
  assert.match(statements[1], /ORDER BY updated DESC, id DESC/);
});

test('kernel client preserves SiYuan error messages and rejects malformed envelopes', async () => {
  const errorClient = new SiYuanKernelClient(async () => response(null, 1, 'locked'));
  await assert.rejects(errorClient.post('/api/test', {}), /locked/);
  const errorWithoutData = new SiYuanKernelClient(
    async () => new Response(JSON.stringify({ code: 1, msg: 'read only' }), { status: 200 }),
  );
  await assert.rejects(errorWithoutData.post('/api/test', {}), /read only/);
  const malformed = new SiYuanKernelClient(async () => new Response('{}', { status: 200 }));
  await assert.rejects(malformed.post('/api/test', {}), /响应格式不正确/);
});

test('Task adapter reads page, block, text stats and attributes through neutral values', async () => {
  const adapter = new SiYuanTaskAdapter(
    new SiYuanKernelClient(async (url) => {
      if (String(url).endsWith('getBlockAttrs'))
        return response({ id: 'block', 'custom-challenge': 'daily', ignored: 7 });
      const call = requests.shift();
      assert.ok(call);
      return response(call);
    }),
  );
  const requests: unknown[] = [
    [{ id: 'page', content: 'Page', hpath: '/Page', box: 'book' }],
    [
      {
        id: 'block',
        parent_id: 'page',
        root_id: 'page',
        type: 'p',
        subtype: '',
        markdown: 'hello',
        content: 'hello',
        created: '20260101000000',
        updated: '20261101000000',
      },
    ],
    [{ block_count: '3', character_count: '12' }],
    [],
  ];
  assert.equal((await adapter.getPage('page')).title, 'Page');
  assert.equal((await adapter.getBlock('block')).markdown, 'hello');
  assert.deepEqual(await adapter.getPageTextStats('page'), {
    blockCount: 3,
    characterCount: 12,
  });
  assert.equal(await adapter.getPageTextStats('missing-page'), null);
  assert.deepEqual(await adapter.getBlockAttrs('block'), {
    id: 'block',
    'custom-challenge': 'daily',
  });
});

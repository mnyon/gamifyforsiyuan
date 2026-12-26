import assert from 'node:assert/strict';
import test from 'node:test';
import { SiYuanCafePageReader } from '../src/adapters/siyuan/SiYuanCafePageReader.js';
import { SiYuanKernelClient } from '../src/adapters/siyuan/SiYuanKernelClient.js';

test('the cafe page reader returns bounded titles and excerpts for reading-window pages', async () => {
  const calls: { path: string; body: { stmt?: string } }[] = [];
  const client = new SiYuanKernelClient(async (path, init) => {
    const body = JSON.parse(String(init?.body)) as { stmt?: string };
    calls.push({ path: String(path), body });
    const data = body.stmt?.includes('AS title')
      ? [{ id: 'page-1', title: '雨天' }]
      : [{ id: 'page-1', text: '窗外下雨的时候，路灯被拉得很长。' }];
    return Response.json({ code: 0, data });
  });
  const reader = new SiYuanCafePageReader(client);
  const pages = await reader.read(['page-1', 'bad id', 'page-1']);
  assert.deepEqual(pages, [
    { pageId: 'page-1', title: '雨天', text: '窗外下雨的时候，路灯被拉得很长。' },
  ]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.path, '/api/query/sql');
  assert.match(calls[0]?.body.stmt ?? '', /'page-1'/);
  assert.equal(calls[0]?.body.stmt?.includes('bad id'), false);
});

test('the cafe page reader rejects malformed query results', async () => {
  const client = new SiYuanKernelClient(async () => Response.json({ code: 0, data: 'nope' }));
  const reader = new SiYuanCafePageReader(client);
  await assert.rejects(() => reader.read(['page-1']), /不是数组/);
});

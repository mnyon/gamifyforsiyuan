import test from 'node:test';
import assert from 'node:assert/strict';
import { plugin } from './plugin-harness.js';

test('workspace connection is opt-in, reuses synced credentials, and never resaves unchanged secrets', async () => {
  let file: unknown = null,
    reads = 0,
    writes = 0;
  const p = plugin(false, {
    FormData,
    Blob,
    fetch: async (url: string, options: { body: FormData }) => {
      if (url.endsWith('getFile')) {
        reads++;
        return file ? { ok: true, status: 200, json: async () => file } : { status: 202 };
      }
      writes++;
      file = JSON.parse(await (options.body.get('file') as File).text());
      return { ok: true, json: async () => ({ code: 0 }) };
    },
  });
  p.name = 'gamify-for-siyuan';
  p.storeKey = 'shared';
  p.testMode = false;
  p.credentials = {};
  p.view.credentials = () => {};
  const value = {
    userId: '11111111-1111-4111-8111-111111111111',
    token: '22222222-2222-4222-8222-222222222222',
  };
  await p.saveConnection(value);
  assert.equal(reads, 0);
  assert.equal(writes, 0);
  await p.saveConnection({ ...value, syncCredentials: true });
  assert.equal(writes, 1);
  p.credentials = {};
  assert.equal(await p.restoreSharedConnection(), true);
  assert.equal(p.credentials.userId, value.userId);
  await p.saveConnection(p.credentials);
  assert.equal(writes, 1);
  await p.saveConnection(value);
  assert.equal(writes, 2);
  assert.deepEqual(file, { version: 1, enabled: false });
  p.credentials = { ...value };
  const before = reads;
  await p.restoreSharedConnection();
  assert.equal(reads, before);
  p.testMode = true;
  await p.saveConnection({ ...value, syncCredentials: true });
  await p.restoreSharedConnection();
  assert.equal(writes, 2);
});

test('failed shared connection save preserves plugin credentials and does not commit local values', async () => {
  let writes = 0;
  const p = plugin(false, {
    FormData,
    Blob,
    fetch: async (url: string) =>
      url.endsWith('getFile')
        ? { status: 202 }
        : { ok: true, json: async () => ({ code: -1, msg: 'disk full' }) },
    localStorage: { getItem: () => null, setItem: () => writes++ },
  });
  p.name = 'gamify-for-siyuan';
  p.storeKey = 'failed-shared';
  p.testMode = false;
  const current = { sound: false };
  p.credentials = current;
  await assert.rejects(
    p.saveConnection({
      userId: '11111111-1111-4111-8111-111111111111',
      token: '22222222-2222-4222-8222-222222222222',
      syncCredentials: true,
    }),
    /disk full/,
  );
  assert.equal(p.credentials, current);
  assert.equal(writes, 0);
});

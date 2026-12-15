import assert from 'node:assert/strict';
import test from 'node:test';
import type { FileFetcher } from '../src/adapters/siyuan/JsonFileStore.js';
import { RewardAuditLog } from '../src/features/progress/adapters/RewardAuditLog.js';
import { reportPluginError } from '../src/plugin/errorReporting.js';
import { memorySiYuan } from './support.js';

test('reward audit keeps the newest 200 entries and reloads them', async (context) => {
  const original = { info: console.info, warn: console.warn };
  console.info = () => {};
  console.warn = () => {};
  context.after(() => {
    console.info = original.info;
    console.warn = original.warn;
  });

  let stored: unknown = null;
  let writes = 0;
  const fetcher: FileFetcher = async (path, options) => {
    if (path.endsWith('getFile'))
      return {
        ok: true,
        status: stored === null ? 202 : 200,
        json: async () => stored,
      };
    const form = options.body as FormData;
    const file = form.get('file') as Blob;
    stored = JSON.parse(await file.text());
    writes++;
    return { ok: true, status: 200, json: async () => ({ code: 0 }) };
  };

  const log = new RewardAuditLog('gamify-for-siyuan', fetcher);
  await log.load();
  for (let index = 0; index < 205; index++)
    log.record({ at: index, kind: 'reward', action: 'sent' });
  await log.flush();

  const document = stored as { version: number; entries: Array<{ at: number }> };
  assert.equal(document.version, 1);
  assert.equal(document.entries.length, 200);
  assert.equal(document.entries.at(0)?.at, 5);
  assert.ok(log.path.endsWith('/reward-audit.json'));

  const restored = new RewardAuditLog('gamify-for-siyuan', fetcher);
  await restored.load();
  restored.record({ at: 999, kind: 'connection', action: 'connected' });
  await restored.flush();

  const merged = stored as { entries: Array<{ at: number }> };
  assert.equal(merged.entries.length, 200);
  assert.equal(merged.entries.at(0)?.at, 6);
  assert.equal(merged.entries.at(-1)?.at, 999);
  assert.equal(writes, 206);
});

test('unreadable and unwritable audit files never reject the reward flow', async () => {
  const failures: unknown[] = [];
  const fetcher: FileFetcher = async (path) => {
    if (path.endsWith('getFile')) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: false, status: 500, json: async () => ({ code: -1, msg: 'disk full' }) };
  };
  const original = console.warn;
  console.warn = (...args: unknown[]) => failures.push(args);
  try {
    const log = new RewardAuditLog('gamify-for-siyuan', fetcher);
    await log.load();
    log.record({ at: 1, kind: 'connection', action: 'connect-failed' });
    await log.flush();
    assert.equal(failures.length, 2);
    assert.ok(failures.every((args) => Array.isArray(args) && args.length === 1));
  } finally {
    console.warn = original;
  }
});

test('saving an audit event removes legacy sensitive fields and omits new raw errors', async () => {
  const disk = memorySiYuan();
  const audit = new RewardAuditLog('gamify-for-siyuan', disk.fetcher);
  const secret = 'private-sample';
  disk.setJson(audit.path, {
    version: 1,
    entries: [
      {
        at: 1,
        kind: 'reward',
        action: 'sent',
        to: 'sent',
        count: 2,
        message: secret,
        blockId: secret,
      },
      { at: 2, kind: 'connection', action: secret },
    ],
  });
  await audit.load();
  const host = { audit, message: '', render() {} };
  reportPluginError(host, new Error(secret), 'progress.persist');
  await audit.flush();
  assert.equal(host.message, secret);
  assert.doesNotMatch(disk.files.get(audit.path)!, /private-sample|blockId|message/);
  const { entries } = JSON.parse(disk.files.get(audit.path)!);
  assert.deepEqual(entries[0], { at: 1, kind: 'reward', action: 'sent', to: 'sent', count: 2 });
  assert.equal(entries[1]?.action, 'error');
  assert.equal(entries.length, 2);
});

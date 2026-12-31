import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileFetcher } from '../src/adapters/siyuan/JsonFileStore.js';
import {
  CafeJournalVisit,
  forgetCafeEntries,
} from '../src/features/story/application/CafeJournal.js';
import { LocalCafeJournal } from '../src/features/story/adapters/LocalCafeJournal.js';
import { SiYuanCafeJournal } from '../src/features/story/adapters/SiYuanCafeJournal.js';
import { SiYuanStoryStore } from '../src/features/story/adapters/SiYuanStoryStore.js';
import { completeConversation } from '../src/features/story/domain/StoryProgress.js';
import { openCafeWorkspace } from '../src/plugin/cafeWorkspace.js';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
}

function workspaceFile() {
  let stored: unknown = null;
  const fetcher: FileFetcher = async (path, options) => {
    if (path.endsWith('getFile')) {
      return { ok: true, status: stored === null ? 202 : 200, json: async () => stored };
    }
    const file = (options.body as FormData).get('file') as Blob;
    stored = JSON.parse(await file.text());
    return { ok: true, status: 200, json: async () => ({ code: 0 }) };
  };
  return {
    fetcher,
    read: () => stored,
  };
}

test('the workspace cafe journal imports a missing local record and keeps deletes', async () => {
  const storage = memoryStorage();
  const local = new LocalCafeJournal('workspace', storage);
  let entryId = 0;
  const visit = new CafeJournalVisit(local, 'visit-one', 100, () => 'entry-' + ++entryId);
  await visit.record([{ kind: 'player', text: '我把开头改了三次。' }]);

  const workspace = workspaceFile();
  const store = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    storage,
    undefined,
    workspace.fetcher,
  );
  await store.initialize();
  assert.equal(store.read().length, 1);
  assert.deepEqual(workspace.read(), {
    version: 1,
    visits: store.read(),
    deletedEntryIds: [],
    deletedVisitIds: [],
  });
  const continued = new CafeJournalVisit(store, 'visit-one', 100, () => 'entry-' + ++entryId);
  await continued.record([{ kind: 'action', text: '她把杯子往旁边挪了挪。' }]);
  assert.deepEqual(local.read(), []);

  const reopened = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    memoryStorage(),
    undefined,
    workspace.fetcher,
  );
  await reopened.initialize();
  await reopened.update((visits) => forgetCafeEntries(visits, 'visit-one'));
  assert.equal(reopened.read().length, 0);

  const third = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    memoryStorage(),
    undefined,
    workspace.fetcher,
  );
  await third.initialize();
  assert.deepEqual(third.read(), []);
  const document = workspace.read() as { deletedEntryIds: string[]; deletedVisitIds: string[] };
  assert.deepEqual(document.deletedEntryIds, ['entry-1', 'entry-2']);
  assert.deepEqual(document.deletedVisitIds, ['visit-one']);
});

test('workspace cafe story progress imports current local progress and survives a reopened store', async () => {
  const storage = memoryStorage();
  storage.setItem(
    'workspace:cafe-story',
    JSON.stringify({
      version: 1,
      completedConversations: ['cafe-rain'],
    }),
  );
  const workspace = workspaceFile();
  const store = new SiYuanStoryStore(
    'gamify-for-siyuan',
    'workspace',
    storage,
    undefined,
    workspace.fetcher,
  );
  await store.initialize();
  assert.deepEqual(store.read().completedConversations, ['cafe-rain']);

  await store.update((progress) => completeConversation(progress, 'cafe-read-ack'));
  const reopened = new SiYuanStoryStore(
    'gamify-for-siyuan',
    'workspace',
    memoryStorage(),
    undefined,
    workspace.fetcher,
  );
  await reopened.initialize();
  assert.deepEqual(reopened.read().completedConversations, ['cafe-rain', 'cafe-read-ack']);
  assert.equal((workspace.read() as { version: number }).version, 1);
});

test('legacy browser visits merge into the workspace without replacing workspace data or reviving deletions', async () => {
  const storage = memoryStorage();
  storage.setItem(
    'workspace:cafe-journal',
    JSON.stringify({
      version: 1,
      visits: [
        {
          id: 'shared-visit',
          startedAt: 100,
          entries: [
            { id: 'legacy-before', kind: 'girl', text: '旧设备开头。' },
            { id: 'keep-a', kind: 'action', text: '旧版同名内容。' },
            { id: 'legacy-middle', kind: 'action', text: '旧设备中间。' },
            { id: 'deleted-entry', kind: 'girl', text: '这条已经删除。' },
            {
              id: 'recalls-deleted',
              kind: 'girl',
              text: '这条引用了已删除内容。',
              recalls: 'deleted-entry',
            },
            { id: 'keep-zero', kind: 'girl', text: '旧版不同文案。' },
          ],
        },
        {
          id: 'legacy-visit',
          startedAt: 200,
          entries: [{ id: 'legacy-entry', kind: 'girl', text: '旧设备独有访问。' }],
        },
        {
          id: 'deleted-visit',
          startedAt: 250,
          entries: [{ id: 'ghost-entry', kind: 'girl', text: '这条访问已经删除。' }],
        },
      ],
    }),
  );
  let stored: unknown = {
    version: 1,
    visits: [
      {
        id: 'shared-visit',
        startedAt: 100,
        entries: [
          { id: 'keep-a', kind: 'action', text: '工作空间里的第一句。' },
          { id: 'keep-zero', kind: 'girl', text: '工作空间独有文案。' },
        ],
      },
      {
        id: 'workspace-only',
        startedAt: 300,
        entries: [{ id: 'workspace-entry', kind: 'girl', text: '别处的新访问。' }],
      },
    ],
    deletedEntryIds: ['deleted-entry'],
    deletedVisitIds: ['deleted-visit'],
  };
  let writes = 0;
  const fetcher: FileFetcher = async (path, options) => {
    if (path.endsWith('getFile')) return { ok: true, status: 200, json: async () => stored };
    writes++;
    const file = (options.body as FormData).get('file') as Blob;
    stored = JSON.parse(await file.text());
    return { ok: true, status: 200, json: async () => ({ code: 0 }) };
  };
  const store = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    storage,
    undefined,
    fetcher,
  );
  await store.initialize();
  assert.deepEqual(store.read(), [
    {
      id: 'shared-visit',
      startedAt: 100,
      entries: [
        { id: 'legacy-before', kind: 'girl', text: '旧设备开头。' },
        { id: 'keep-a', kind: 'action', text: '工作空间里的第一句。' },
        { id: 'legacy-middle', kind: 'action', text: '旧设备中间。' },
        { id: 'keep-zero', kind: 'girl', text: '工作空间独有文案。' },
      ],
    },
    {
      id: 'legacy-visit',
      startedAt: 200,
      entries: [{ id: 'legacy-entry', kind: 'girl', text: '旧设备独有访问。' }],
    },
    {
      id: 'workspace-only',
      startedAt: 300,
      entries: [{ id: 'workspace-entry', kind: 'girl', text: '别处的新访问。' }],
    },
  ]);
  assert.deepEqual(stored, {
    version: 1,
    visits: store.read(),
    deletedEntryIds: ['deleted-entry'],
    deletedVisitIds: ['deleted-visit'],
  });
  assert.deepEqual(new LocalCafeJournal('workspace', storage).read(), []);
  assert.equal(writes, 1);

  const reopened = new SiYuanCafeJournal(
    'gamify-for-siyuan',
    'workspace',
    storage,
    undefined,
    fetcher,
  );
  await reopened.initialize();
  assert.deepEqual(reopened.read(), store.read());
  assert.equal(writes, 1);
});

test('overlapping echo and revision notice writes survive reopening the workspace journal', async () => {
  const workspace = workspaceFile();
  const open = async () => {
    const store = new SiYuanCafeJournal(
      'gamify-for-siyuan',
      'workspace',
      memoryStorage(),
      undefined,
      workspace.fetcher,
    );
    await store.initialize();
    return store;
  };
  const store = await open();
  let count = 0;
  const visit = new CafeJournalVisit(store, 'visit', 10, () => 'entry-' + ++count);
  await Promise.all([
    visit.record([{ kind: 'reaction', text: '☕', expression: 'quiet' }]),
    visit.record([{ kind: 'girl', text: '你把刚才那一段改了又改。', expression: 'looking-room' }]),
  ]);
  const reopened = await open();
  assert.deepEqual(reopened.read()[0]?.entries, [
    { id: 'entry-1', kind: 'reaction', text: '☕', expression: 'quiet' },
    { id: 'entry-2', kind: 'girl', text: '你把刚才那一段改了又改。', expression: 'looking-room' },
  ]);
});

test('opening the café workspace merges legacy browser visits without asking to replace workspace data', async () => {
  const storage = memoryStorage();
  storage.setItem(
    'workspace:cafe-journal',
    JSON.stringify({
      version: 1,
      visits: [
        {
          id: 'legacy',
          startedAt: 10,
          entries: [{ id: 'legacy-entry', kind: 'girl', text: '旧本机的访问。' }],
        },
      ],
    }),
  );
  const files = new Map<string, unknown>([
    [
      '/data/storage/petal/gamify-for-siyuan/cafe-journal.json',
      {
        version: 1,
        visits: [
          {
            id: 'workspace',
            startedAt: 20,
            entries: [{ id: 'workspace-entry', kind: 'girl', text: '工作空间的访问。' }],
          },
        ],
        deletedEntryIds: [],
        deletedVisitIds: [],
      },
    ],
  ]);
  const originalFetch = globalThis.fetch;
  const originalConfirm = globalThis.confirm;
  let prompted = false;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    if (path === '/api/file/getFile') {
      const target = String(JSON.parse(String(init?.body)).path);
      const value = files.get(target);
      return value === undefined ? new Response(null, { status: 202 }) : Response.json(value);
    }
    if (path === '/api/file/putFile') {
      const form = init?.body as FormData;
      const file = form.get('file') as Blob;
      files.set(String(form.get('path')), JSON.parse(await file.text()));
      return Response.json({ code: 0 });
    }
    throw new Error('unexpected request');
  }) as typeof fetch;
  globalThis.confirm = () => {
    prompted = true;
    return true;
  };
  try {
    const { journal } = await openCafeWorkspace(
      'gamify-for-siyuan',
      'workspace',
      storage,
      undefined,
      () => {
        throw new Error('workspace should not report an error');
      },
    );
    assert.equal(prompted, false);
    assert.deepEqual(journal?.read(), [
      {
        id: 'legacy',
        startedAt: 10,
        entries: [{ id: 'legacy-entry', kind: 'girl', text: '旧本机的访问。' }],
      },
      {
        id: 'workspace',
        startedAt: 20,
        entries: [{ id: 'workspace-entry', kind: 'girl', text: '工作空间的访问。' }],
      },
    ]);
    assert.deepEqual(new LocalCafeJournal('workspace', storage).read(), []);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.confirm = originalConfirm;
  }
});

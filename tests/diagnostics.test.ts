import assert from 'node:assert/strict';
import test from 'node:test';
import { Diagnostics, diagnosticCurrent } from '../src/plugin/Diagnostics.js';
import { diagnosticErrorKind } from '../src/plugin/errorReporting.js';

test('diagnostics retain 30 days and the latest 5000 events per platform', (t) => {
  t.mock.method(console, 'debug', () => {});
  const now = 1796690318832;
  const values = new Map<string, string>();
  values.set(
    'desktop',
    JSON.stringify(
      Array.from({ length: 6000 }, (_, index) => ({
        event: 'todo.scan',
        at: now - 6000 + index,
        outcome: 'ok',
        durationMs: 1,
        pages: 1,
        rows: index,
        localChanges: 0,
        ordinaryConfirmed: 0,
        invalidCreated: 0,
        tooNew: 0,
        guildPending: 0,
        guildMatched: 0,
        guildRequired: 0,
      })),
    ),
  );
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  const diagnostics = new Diagnostics(storage, 'desktop', 'desktop', {}, () => now);
  const reloaded = JSON.parse(diagnostics.export());
  assert.equal(reloaded.version, 3);
  assert.equal(reloaded.storage, 'local');
  assert.equal(reloaded.entries.length, 5000);
  assert.equal(reloaded.entries.at(-1).rows, 5999);
  assert.equal(reloaded.summary.retention.maxEntries, 5000);
  assert.equal(reloaded.summary.retention.maxAgeDays, 30);
  assert.equal(reloaded.summary.retention.truncated, true);

  new Diagnostics(storage, 'mobile', 'mobile').record({ event: 'writer.started' });
  assert.equal(JSON.parse(new Diagnostics(storage, 'mobile', 'mobile').export()).entries.length, 1);
});

test('diagnostics remain exportable during a local storage failure', (t) => {
  t.mock.method(console, 'debug', () => {});
  const diagnostics = new Diagnostics(
    {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    },
    'desktop',
    'desktop',
  );
  diagnostics.record({ event: 'writer.started' });
  diagnostics.record({
    event: 'todo.scanFailed',
    stage: 'query',
    kind: 'timeout',
    durationMs: 15000,
    rows: 17,
  });
  const exported = JSON.parse(diagnostics.export());
  assert.equal(exported.storage, 'memory');
  assert.equal(exported.storageErrorKind, 'quota');
  assert.equal(exported.entries.length, 2);
});

test('diagnostics classify, deduplicate and summarize safe error metadata', (t) => {
  t.mock.method(console, 'debug', () => {});
  const values = new Map<string, string>();
  const diagnostics = new Diagnostics(
    {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    },
    'desktop',
    'desktop',
    {
      frontend: 'browser-desktop',
      secureContext: false,
      webLocks: false,
      randomUUID: false,
      worker: true,
      localStorage: true,
      reducedMotion: false,
      originKind: 'lan-http',
      pluginVersion: '0.9.0',
      testMode: false,
    },
  );
  diagnostics.record({ event: 'writer.started' });
  diagnostics.record({
    event: 'writer.failed',
    stage: 'progress',
    kind: 'timeout',
    durationMs: 15002,
    code: 'GM-WRITER-PROGRESS-TIMEOUT',
  });
  diagnostics.record({
    event: 'plugin.error',
    source: 'plugin',
    kind: 'timeout',
    operation: 'todo.scan',
    name: 'DOMException',
  });
  diagnostics.record({
    event: 'plugin.error',
    source: 'plugin',
    kind: 'timeout',
    operation: 'todo.scan',
    name: 'DOMException',
  });
  diagnostics.record({
    event: 'plugin.error',
    source: 'plugin',
    kind: 'timeout',
    operation: 'editor.prefetch',
    name: 'DOMException',
  });

  const exported = JSON.parse(diagnostics.export());
  assert.equal(exported.version, 3);
  assert.equal(exported.runtime.frontend, 'browser-desktop');
  assert.equal(exported.entries.length, 4);
  assert.equal(
    exported.entries.find((entry: { operation?: string }) => entry.operation === 'todo.scan').count,
    2,
  );
  assert.equal(exported.entries[0].message, undefined);
  assert.deepEqual(exported.summary.lastStartup, {
    outcome: 'failed',
    stage: 'progress',
    kind: 'timeout',
    durationMs: 15002,
    at: exported.entries[1].at,
  });
  assert.equal(exported.summary.lastError.operation, 'editor.prefetch');

  const timeout = new Error('signal timed out');
  timeout.name = 'TimeoutError';
  assert.equal(diagnosticErrorKind(timeout), 'timeout');
  assert.equal(diagnosticErrorKind(new Error('SiYuan HTTP 500')), 'http');
  assert.equal(diagnosticErrorKind(new Error('字段格式不正确')), 'schema');
  assert.equal(
    diagnosticErrorKind(new TypeError('crypto.randomUUID is not a function')),
    'capability',
  );
});

test('current diagnostics snapshot reports state without credentials or note identifiers', () => {
  const now = 1796690318832;
  const current = diagnosticCurrent(
    {
      status: 'waiting',
      active: true,
      storageFailed: false,
      testMode: false,
      switchingMode: false,
      connecting: false,
      refreshing: false,
      scanning: false,
      sending: false,
      resolving: false,
      adventureBusy: false,
      guildBusy: false,
      rewardSchedule: {
        snapshot: () => ({
          autoRetryBlocked: false,
          queueAttempts: 2,
          nextReconnectInMs: 60000,
          nextSettlementInMs: 30000,
        }),
      },
      writerReady: false,
      writerFailedStage: 'progress',
      writerFailureCode: 'GM-WRITER-PROGRESS-TIMEOUT',
      lastScan: now - 120000,
      lastScanOutcome: 'failed',
      lastScanDurationMs: 15000,
      lastScanRows: 1706,
      credentials: {
        userId: 'secret-user-id',
        token: 'secret-token',
        syncCredentials: false,
      },
      client: null,
      editing: {},
      view: { caretFollower: null },
      engine: {
        state: {
          pending: {},
          rewards: [{ status: 'queued' }, { status: 'uncertain' }, { status: 'sent' }],
        },
      },
      activityLedger: { days: { '2026-12-08': {} } },
    },
    now,
  );
  assert.equal(current.writer.failedStage, 'progress');
  assert.equal(current.scan.lastOutcome, 'failed');
  assert.equal(current.scan.ageMs, 120000);
  assert.equal(current.rewards.queued, 1);
  assert.equal(current.rewards.uncertain, 1);
  assert.equal(current.rewards.sent, 1);
  assert.equal(current.rewards.nextReconnectInMs, 60000);
  assert.equal(current.connection.configured, true);
  assert.equal(current.connection.syncEnabled, false);
  assert.equal(current.activity.days, 1);
  assert.equal(JSON.stringify(current).includes('secret-user-id'), false);
  assert.equal(JSON.stringify(current).includes('secret-token'), false);
});

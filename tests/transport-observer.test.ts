import assert from 'node:assert/strict';
import test from 'node:test';
import {
  beginTransport,
  failedTransportOutcome,
  habiticaEndpoint,
  setTransportObserver,
  siyuanEndpoint,
  transportOutcome,
  type TransportObservation,
} from '../src/adapters/TransportObserver.js';

test('transport endpoints keep API names without block ids or query strings', () => {
  assert.equal(siyuanEndpoint('/api/query/sql?token=secret'), '/api/query/sql');
  assert.equal(
    habiticaEndpoint('/tasks/20261208000000-abcdefg/score/up?foo=bar'),
    '/tasks/:id/score/up',
  );
  assert.equal(habiticaEndpoint('/user/buy/armor_warrior_1'), '/user/buy/:key');
  assert.equal(habiticaEndpoint('/content?language=zh'), '/content');
});

test('transport outcomes distinguish timeout, abort, network and schema failures', () => {
  const timeout = new DOMException('signal timed out', 'TimeoutError');
  assert.equal(transportOutcome(timeout), 'timeout');
  assert.equal(transportOutcome(new DOMException('aborted', 'AbortError')), 'abort');
  assert.equal(transportOutcome(new TypeError('Failed to fetch')), 'network');
  assert.equal(transportOutcome(new Error('JSON 格式不正确')), 'schema');
  assert.equal(failedTransportOutcome(timeout, 200, 0), 'timeout');
  assert.equal(failedTransportOutcome(new Error('bad'), 500), 'http');
  assert.equal(failedTransportOutcome(new Error('bad'), 200, 7), 'api');
});

test('transport observer records failures without exposing request bodies', () => {
  const observed: TransportObservation[] = [];
  const restore = setTransportObserver((event) => observed.push(event));
  try {
    const finish = beginTransport({
      transport: 'siyuan',
      operation: 'file.read',
      endpoint: '/api/file/getFile',
      method: 'POST',
      timeoutMs: 15000,
    });
    finish('timeout', { status: 200 });
    assert.equal(observed.length, 1);
    assert.deepEqual(
      {
        transport: observed[0].transport,
        operation: observed[0].operation,
        endpoint: observed[0].endpoint,
        outcome: observed[0].outcome,
        status: observed[0].status,
      },
      {
        transport: 'siyuan',
        operation: 'file.read',
        endpoint: '/api/file/getFile',
        outcome: 'timeout',
        status: 200,
      },
    );
    assert.equal('body' in observed[0], false);
  } finally {
    restore();
  }
});

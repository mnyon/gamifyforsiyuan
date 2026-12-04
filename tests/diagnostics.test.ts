import assert from 'node:assert/strict';
import test from 'node:test';
import { Diagnostics } from '../src/plugin/Diagnostics.js';

test('diagnostics retain the latest 500 events across reloads per platform', (t) => {
  t.mock.method(console, 'debug', () => {});
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  const desktop = new Diagnostics(storage, 'desktop', 'desktop');
  desktop.record({ event: 'writer.started' });
  for (let i = 0; i < 500; i++) desktop.record({ event: 'todo.scanFailed' });
  new Diagnostics(storage, 'mobile', 'mobile').record({ event: 'writer.started' });

  const reloaded = JSON.parse(new Diagnostics(storage, 'desktop', 'desktop').export());
  assert.equal(reloaded.storage, 'local');
  assert.equal(reloaded.entries.length, 500);
  assert.ok(
    reloaded.entries.every((entry: { event: string }) => entry.event === 'todo.scanFailed'),
  );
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
  diagnostics.record({ event: 'todo.scanFailed' });
  const exported = JSON.parse(diagnostics.export());
  assert.equal(exported.storage, 'memory');
  assert.equal(exported.entries.length, 2);
});

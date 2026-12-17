import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { plugin } from './plugin-harness.js';

const outputDirectories = ['dist/gamify-for-siyuan', 'dist/test/gamify-for-siyuan'];
for (const directory of outputDirectories) {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(directory + '/obsolete-release-file.txt', 'stale');
}
execFileSync(process.execPath, [
  '--import',
  'tsx',
  'tools/build.ts',
  '--test-mode',
  '--skip-package',
]);
execFileSync(process.execPath, ['--import', 'tsx', 'tools/build.ts', '--skip-package']);

test('build removes stale release output while preserving development sources', () => {
  for (const directory of outputDirectories) {
    assert.equal(fs.existsSync(directory + '/obsolete-release-file.txt'), false);
    assert.ok(fs.existsSync(directory + '/index.js'));
    assert.equal(
      fs.readFileSync(directory + '/docs/Document.md', 'utf8'),
      fs.readFileSync('docs/Document.md', 'utf8'),
    );
    for (const [installed, source] of [
      ['docs/world/LICENSE.md', 'docs/world/LICENSE.md'],
      ['licenses/delaunator.txt', 'node_modules/delaunator/LICENSE'],
      ['licenses/robust-predicates.txt', 'node_modules/robust-predicates/LICENSE'],
    ])
      assert.deepEqual(fs.readFileSync(directory + '/' + installed), fs.readFileSync(source));
  }
  assert.ok(fs.existsSync('tests/fixtures/plugin-simulation/TestPlugin.ts'));
});

test('production build excludes test controls and simulated action methods', () => {
  const p = plugin(false);
  assert.equal(p.testAction, undefined);
  assert.equal(Reflect.get(p, 'setTestMode'), undefined);
  const code = fs.readFileSync('dist/gamify-for-siyuan/index.js', 'utf8');
  assert.doesNotMatch(code, /TEST_BUILD/);
  assert.doesNotMatch(code, /模拟完成 TODO|预览金币特效/);
  assert.equal(typeof plugin(true).testAction, 'function');
});

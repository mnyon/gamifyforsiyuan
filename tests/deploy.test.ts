import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

test('dry run reports stale files without building, changing the plugin or creating a target', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-deploy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'installed');
  const script = path.join(root, 'tools', 'deploy.mts');
  fs.mkdirSync(path.dirname(script));
  fs.copyFileSync('tools/deploy.ts', script);
  const source = path.join(root, 'dist', 'gamify-for-siyuan');
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(path.join(source, 'plugin.json'), 'new');
  const preview = () =>
    execFileSync(
      process.execPath,
      ['--import', 'tsx', script, '--dry-run', '--clean', '--to', target],
      { encoding: 'utf8' },
    );
  assert.match(preview(), /plugin.json/);
  assert.equal(fs.existsSync(target), false);
  fs.mkdirSync(path.join(target, '.git'), { recursive: true });
  fs.writeFileSync(path.join(target, 'plugin.json'), 'old');
  fs.writeFileSync(path.join(target, 'stale.txt'), 'old');
  fs.writeFileSync(path.join(target, '.git', 'config'), 'keep');
  const result = preview();
  assert.match(result, /将清理 stale.txt/);
  assert.doesNotMatch(result, /config/);
  for (const file of ['plugin.json', 'stale.txt'])
    assert.equal(fs.readFileSync(path.join(target, file), 'utf8'), 'old');
});

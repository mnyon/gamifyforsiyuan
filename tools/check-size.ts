import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Compare with the integration branch when available. Source archives can
// still run checks without a Git checkout.
function baseline() {
  for (const ref of ['origin/main', 'HEAD']) {
    const result = spawnSync(
      'git',
      ['ls-tree', '-r', '--name-only', '-z', ref, 'src', 'tests', 'tools'],
      { encoding: 'utf8' },
    );
    if (result.status === 0) return { ref, files: new Set(result.stdout.split('\0')) };
  }
  return { ref: 'no Git baseline', files: undefined };
}

const base = baseline();
const warnings: string[] = [];
const artwork: string[] = [];
for (const root of ['src', 'tools', 'tests']) {
  for (const entry of fs.readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(?:ts|css)$/.test(entry)) continue;
    const file = path.join(root, entry).replaceAll('\\', '/');
    const source = fs.readFileSync(file, 'utf8');
    const lines = source.split('\n').length - Number(source.endsWith('\n'));
    const target = file.endsWith('.css') ? 600 : base.files?.has(file) === false ? 300 : 500;
    if (lines <= target) continue;
    const data =
      /\/(?:backgrounds|characters)\/.+/.test(file) &&
      source.split('\n').some((row) => row.length >= 180);
    (data ? artwork : warnings).push(file + ' (' + lines + '/' + target + ')');
  }
}
console.log('Size review against ' + base.ref + ' (advisory)');
for (const file of warnings.sort()) console.warn('Review scope: ' + file);
for (const file of artwork.sort()) console.log('Pixel data: ' + file);

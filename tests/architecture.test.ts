import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

test('production plugin uses TypeScript sources and cannot import simulation entries', async () => {
  const result = await build({
    entryPoints: ['src/plugin/main.ts'],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'cjs',
    external: ['siyuan'],
    loader: { '.css': 'text' },
    define: { TEST_BUILD: 'false' },
    metafile: true,
  });
  for (const input of Object.keys(result.metafile.inputs)) {
    const file = input.replaceAll('\\', '/');
    const bundledDependency =
      file.startsWith('node_modules/delaunator/') ||
      file.startsWith('node_modules/robust-predicates/');
    assert.ok(
      bundledDependency ||
        file.endsWith('.ts') ||
        file.endsWith('.css') ||
        (file.startsWith('src/') && file.endsWith('.json')),
      file,
    );
    assert.ok(file.startsWith('src/') || bundledDependency, file);
  }
  const source = result.outputFiles[0].text;
  assert.doesNotMatch(source, /模拟完成 TODO|预览金币特效|testAction\(/);
  for (const legacy of [
    'shell.cjs',
    'ui.js',
    'adventure.js',
    'editing.js',
    'reader.js',
    'icon.js',
    'engine.js',
    'activity.js',
    'storage.js',
  ])
    assert.equal(fs.existsSync(legacy), false, legacy);
});

// Validate the resolved runtime graph; the source check below also covers type-only imports.
test('migrated use cases depend only on their application contracts and domain', async () => {
  const result = await build({
    entryPoints: [
      'src/features/progress/application/settleRewards.ts',
      'src/features/progress/application/reconcileRewards.ts',
      'src/features/progress/application/persistence.ts',
      'src/features/connection/application/manageConnection.ts',
      'src/features/companion/application/executeAction.ts',
      'src/features/companion/application/acknowledgeAction.ts',
      'src/features/companion/application/projections.ts',
      'src/features/task/application/ports.ts',
      'src/features/task/application/runTask.ts',
    ],
    bundle: true,
    write: false,
    outdir: 'unused',
    platform: 'neutral',
    metafile: true,
  });
  for (const input of Object.keys(result.metafile.inputs))
    assert.match(
      input.replaceAll('\\', '/'),
      /^src\/features\/(progress|connection|companion|task)\/(application|domain)\//,
      input,
    );
});

test('Habitica client and companion projections contain no legacy JS dependency', async () => {
  const result = await build({
    entryPoints: [
      'src/adapters/habitica/HabiticaClient.ts',
      'src/features/companion/application/projections.ts',
    ],
    bundle: true,
    write: false,
    outdir: 'unused',
    platform: 'browser',
    metafile: true,
  });
  for (const input of Object.keys(result.metafile.inputs))
    assert.match(input.replaceAll('\\', '/'), /^src\/.*\.ts$/, input);
  for (const legacy of ['habitica.js', 'companion-model.js'])
    assert.equal(fs.existsSync(legacy), false, legacy);
});

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.name.endsWith('.ts')) files.push(full);
  }
  return files;
}

test('module imports use .js extensions', () => {
  for (const root of ['src', 'tests', 'tools']) {
    for (const file of walk(root)) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/(?:from\s+|import\s*\()\s*['"]([^'"]+)['"]/g)) {
        assert.ok(!match[1].endsWith('.ts'), file + ' -> ' + match[1]);
      }
    }
  }
});

function assertLayer(file: string, source: string, base: string, layer: string) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(
    code,
    /\b(?:window|document|fetch|localStorage|sessionStorage|indexedDB|XMLHttpRequest)\b/,
    file,
  );
  const specifiers =
    /(?:\bfrom\s+|\bimport\s+(?:type\s+)?|\b(?:import|require)\s*\(\s*)['"]([^'"]+)['"]/g;
  for (const [, dependency] of code.matchAll(specifiers)) {
    if (path.basename(base) === 'world' && layer === 'domain' && dependency === 'delaunator')
      continue;
    assert.ok(dependency.startsWith('.'), file + ' -> ' + dependency);
    const relative = path
      .relative(base, path.resolve(path.dirname(file), dependency))
      .replaceAll('\\', '/');
    assert.ok(
      relative.startsWith('domain/') ||
        (layer === 'application' && relative.startsWith('application/')),
      file + ' -> ' + dependency,
    );
  }
}

test('every feature keeps nested domain and application code independent of host and adapters', () => {
  for (const feature of fs.readdirSync('src/features')) {
    const base = path.join('src/features', feature);
    for (const layer of ['domain', 'application']) {
      const directory = path.join(base, layer);
      if (!fs.existsSync(directory)) continue;
      for (const file of walk(directory))
        assertLayer(file, fs.readFileSync(file, 'utf8'), base, layer);
    }
  }
});

test('nested application code can reach domain types but cannot cross into adapters or host storage', () => {
  const base = 'src/features/story';
  const file = base + '/application/characters/CafePoses.ts';
  assertLayer(file, "import type { Pose } from '../../domain/Pose.js';", base, 'application');
  for (const code of [
    "import type { Store } from '../../adapters/store.js';",
    "import '../../adapters/store.js';",
    "import('node:fs')",
    "localStorage.getItem('key')",
  ])
    assert.throws(() => assertLayer(file, code, base, 'application'), assert.AssertionError);
});

test('world browser and worker entries bundle only world sources and Delaunay dependencies', async () => {
  const result = await build({
    entryPoints: [
      'src/features/world/createWorldMapGenerator.ts',
      'src/features/world/worker/worldWorker.ts',
    ],
    outdir: 'unused',
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'esm',
    metafile: true,
  });
  for (const input of Object.keys(result.metafile.inputs)) {
    const file = input.replaceAll('\\', '/');
    assert.match(
      file,
      /^(?:src\/features\/world\/|node_modules\/(?:delaunator|robust-predicates)\/)/,
      file,
    );
  }
});

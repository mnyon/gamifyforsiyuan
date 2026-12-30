import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readStorySource } from './story-source.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = path.join(root, 'dist');

export function pluginDirectory(directory: string, testBuild: boolean) {
  return path.join(directory, ...(testBuild ? ['test'] : []), 'gamify-for-siyuan');
}

export async function buildPlugin(directory: string, testBuild: boolean, preview: boolean) {
  readStorySource();
  const out = pluginDirectory(directory, testBuild);
  if (!path.resolve(out).startsWith(dist + path.sep)) throw Error('Invalid output directory');
  fs.rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  fs.mkdirSync(out, { recursive: true });
  const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
  const manifest = JSON.parse(read('plugin.json')) as { version: string; displayName?: unknown };
  const { build } = await import('esbuild');
  const workerBuild = await build({
    entryPoints: [path.join(root, 'src/features/world/worker/worldWorker.ts')],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
  });
  const worldWorkerSource = workerBuild.outputFiles?.[0]?.text;
  if (!worldWorkerSource) throw new Error('World worker build produced no output');
  await build({
    entryPoints: [
      path.join(
        root,
        testBuild ? 'tests/fixtures/plugin-simulation/TestPlugin.ts' : 'src/plugin/main.ts',
      ),
    ],
    outfile: path.join(out, 'index.js'),
    bundle: true,
    platform: 'browser',
    format: 'cjs',
    footer: { js: 'module.exports = module.exports.default;' },
    target: 'es2022',
    external: ['siyuan'],
    loader: { '.css': 'text' },
    define: {
      TEST_BUILD: String(testBuild),
      PLUGIN_VERSION: JSON.stringify(manifest.version),
      __WORLD_WORKER_SOURCE__: JSON.stringify(worldWorkerSource),
    },
  });
  if (preview)
    await build({
      entryPoints: [path.join(root, 'tests/fixtures/plugin-simulation/preview.ts')],
      outfile: path.join(root, 'dist/dev/preview.js'),
      bundle: true,
      platform: 'browser',
      format: 'iife',
      globalName: 'GamifyPreview',
      target: 'es2022',
      loader: { '.css': 'text' },
      define: { __WORLD_WORKER_SOURCE__: JSON.stringify(worldWorkerSource) },
    });
  const packageFiles = new Map<string, string>([
    ...[
      'plugin.json',
      'README.md',
      'README.zh-CN.md',
      'docs/Document.md',
      'docs/world/LICENSE.md',
      'icon.svg',
      'icon.png',
      'preview.png',
      'THIRD-PARTY-NOTICES.md',
      'LICENSE',
      'LICENSE-HABITICA.txt',
    ].map((file): [string, string] => [file, file]),
    ['licenses/delaunator.txt', 'node_modules/delaunator/LICENSE'],
    ['licenses/robust-predicates.txt', 'node_modules/robust-predicates/LICENSE'],
  ]);
  for (const [file, source] of packageFiles) {
    fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
    fs.copyFileSync(path.join(root, source), path.join(out, file));
  }
  if (testBuild) {
    manifest.displayName = {
      default: 'Gamify for SiYuan · Test',
      'zh-CN': 'Gamify for SiYuan · 测试版',
    };
    fs.writeFileSync(path.join(out, 'plugin.json'), JSON.stringify(manifest, null, 2) + '\n');
  }
  fs.cpSync(path.join(root, 'assets'), path.join(out, 'assets'), { recursive: true });
  fs.cpSync(path.join(root, 'images'), path.join(out, 'images'), { recursive: true });
  fs.writeFileSync(
    path.join(out, 'index.css'),
    '/* Component styles are isolated in Shadow DOM. */\n',
  );

  return { out, packageFiles };
}

import fs from 'node:fs';
import path from 'node:path';
import { buildPlugin, pluginDirectory } from '../tools/plugin-build.js';

// Each suite owns a fresh pair of bundles. A direct node --test invocation
// without the suite runner prepares its own pair instead of reading dist.
export async function prepareTestBuilds() {
  const dist = path.resolve('dist');
  fs.mkdirSync(dist, { recursive: true });
  const directory = fs.mkdtempSync(path.join(dist, 'test-run-'));
  process.once('exit', () => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5 }));
  for (const testBuild of [false, true]) {
    const out = pluginDirectory(directory, testBuild);
    fs.mkdirSync(out, { recursive: true });
    // Exercise cleaning on the same builds consumed by the integration tests.
    fs.writeFileSync(path.join(out, 'obsolete-release-file.txt'), 'stale');
    await buildPlugin(directory, testBuild, false);
  }
  return directory;
}

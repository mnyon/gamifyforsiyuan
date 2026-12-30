import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { prepareTestBuilds } from '../tests/test-builds.js';

const args = process.argv.slice(2);
const unit = args[0] === '--unit';
if (unit) args.shift();
const options = args.filter((arg) => arg.startsWith('--test-name-pattern='));
const selected = args.filter((arg) => !options.includes(arg)).map((arg) => path.relative('.', arg));
const root = 'tests';
const available = fs
  .readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.test.ts'))
  .map((file) => path.join(root, file))
  .sort();

const files: string[] = [];
let needsBuild = false;
for (const file of selected.length ? selected : available) {
  if (!available.includes(file)) throw new Error('Unknown test file: ' + file);
  const integration = fs.readFileSync(file, 'utf8').includes('plugin-harness.js');
  if (unit && integration) {
    if (selected.length) throw new Error('Plugin test requires npm test -- ' + file);
    continue;
  }
  needsBuild ||= integration;
  files.push(file);
}
if (!files.length) throw new Error('No tests selected');
const env = { ...process.env };
delete env.GAMIFY_TEST_BUILD_DIR;
if (needsBuild) env.GAMIFY_TEST_BUILD_DIR = await prepareTestBuilds();
const result = spawnSync(
  process.execPath,
  [
    '--import',
    'tsx',
    '--test',
    unit ? '--test-concurrency=3' : '--test-concurrency=1',
    ...options,
    ...files,
  ],
  { env, stdio: 'inherit' },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

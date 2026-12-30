import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

interface DeployOptions {
  to?: string;
  build: boolean;
  test: boolean;
  dryRun: boolean;
  clean: boolean;
  force: boolean;
  help: boolean;
}

function usage(): void {
  console.log(`用法:
  npm run deploy -- --to "<插件目录>" [选项]
  npm run deploy -- "<插件目录>" [选项]

示例:
  npm run deploy -- --to "C:\\SiYuan\\data\\plugins\\gamify-for-siyuan"

选项:
  --to <path>   目标插件目录（通常以 gamify-for-siyuan 结尾）
  --no-build    不执行 build，直接同步已有 dist
  --test        使用测试构建 dist/test/gamify-for-siyuan
  --dry-run     按现有 dist 预览同步和清理，不构建、不写入
  --clean       删除目标中源构建不存在的旧文件（保留 .git/.svn/node_modules）
  --force       目标目录不像插件目录时仍继续
  --help        显示本帮助`);
}

function parseArgs(argv: readonly string[]): DeployOptions {
  const options: DeployOptions = {
    build: true,
    test: false,
    dryRun: false,
    clean: false,
    force: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--no-build') options.build = false;
    else if (arg === '--test' || arg === '--test-mode') options.test = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--clean') options.clean = true;
    else if (arg === '--force') options.force = true;
    else if (arg === '--to') options.to = argv[++index];
    else if (arg.startsWith('--to=')) options.to = arg.slice(5);
    else if (!arg.startsWith('-') && !options.to) options.to = arg;
    else throw new Error('无法识别的参数：' + arg);
  }
  return options;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function walk(directory: string, base = directory): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full, base));
    else files.push(path.relative(base, full));
  }
  return files;
}

function inside(directory: string, candidate: string): boolean {
  const relative = path.relative(directory, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

const options = parseArgs(process.argv.slice(2));
if (options.help) {
  usage();
  process.exit(0);
}
if (!options.to) {
  usage();
  process.exit(1);
}

const source = path.join(root, 'dist', ...(options.test ? ['test'] : []), 'gamify-for-siyuan');
const target = path.resolve(process.cwd(), options.to);

if (target === path.parse(target).root) fail('拒绝部署到磁盘根目录。');
if (target === path.resolve(root)) fail('拒绝部署到仓库根目录。');
if (inside(source, target)) fail('目标不能位于构建产物目录内部。');
if (inside(path.join(root, 'dist'), target)) fail('目标不能位于 dist 目录内部。');

if (options.build && !options.dryRun) {
  console.log(`正在构建${options.test ? '测试版' : '正式版'}……`);
  const args = ['--import', 'tsx', 'tools/build.ts'];
  if (options.test) args.push('--test-mode');
  const build = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

if (!fs.existsSync(path.join(source, 'plugin.json'))) {
  fail(`构建产物不存在：${source}\n请先执行 npm run build${options.test ? ':test' : ''}。`);
}

if (fs.existsSync(target)) {
  if (!fs.statSync(target).isDirectory()) fail(`目标不是目录：${target}`);
  const entries = fs.readdirSync(target);
  const looksLikePlugin =
    entries.length === 0 ||
    entries.includes('plugin.json') ||
    entries.includes('index.js') ||
    path.basename(target) === 'gamify-for-siyuan';
  if (!looksLikePlugin && !options.force) {
    fail(`目标目录看起来不是插件目录：${target}\n` + '确认路径无误后，加 --force 继续。');
  }
} else if (!options.dryRun) {
  fs.mkdirSync(target, { recursive: true });
}

const files = walk(source);
const expected = new Set(files.map((file) => path.normalize(file)));
const skip = new Set(['.git', '.svn', 'node_modules']);
function obsoleteFiles() {
  if (!fs.existsSync(target)) return [];
  return walk(target).filter((file) => !skip.has(file.split(path.sep)[0]) && !expected.has(file));
}
if (options.dryRun) {
  console.log(`将同步 ${files.length} 个文件：\n${source}\n→ ${target}`);
  for (const file of files) console.log('  ' + file);
  if (options.clean) for (const file of obsoleteFiles()) console.log('将清理 ' + file);
  process.exit(0);
}

try {
  for (const entry of fs.readdirSync(source)) {
    fs.cpSync(path.join(source, entry), path.join(target, entry), {
      recursive: true,
      force: true,
    });
  }

  if (options.clean) {
    let removed = 0;
    for (const file of obsoleteFiles()) {
      fs.rmSync(path.join(target, file), { force: true });
      removed++;
    }
    console.log(`已清理 ${removed} 个旧文件。`);
  }
} catch (error) {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') {
    fail(
      '写入插件目录失败：目标文件可能被思源占用。\n' +
        '请先在思源中停用插件，或完全退出思源后重试。',
    );
  }
  throw error;
}

console.log(`已部署 ${files.length} 个文件：\n${source}\n→ ${target}`);

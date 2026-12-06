import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import {
  chronicleConfigHash,
  parseChronicleConfig,
} from '../src/features/world/application/chronicle/ChronicleConfig.js';
import { DEFAULT_CHRONICLE_CONFIG } from '../src/features/world/application/chronicle/DefaultChronicleConfig.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = path.join(root, 'src/features/world/application/chronicle/defaultChronicle.json');
const template = path.join(root, 'tools/chronicle-editor/template.html');
const main = path.join(root, 'tools/chronicle-editor/main.ts');
const styles = path.join(root, 'tools/chronicle-editor/styles.css');
const token = crypto.randomBytes(24).toString('hex');
const maxBody = 256 * 1024;
let activePort = 0;

function option(name: string, fallback: string): string {
  const exact = process.argv.find((arg) => arg === name);
  if (exact) return process.argv[process.argv.indexOf(exact) + 1] ?? fallback;
  const prefixed = process.argv.find((arg) => arg.startsWith(name + '='));
  return prefixed ? prefixed.slice(name.length + 1) : fallback;
}

async function editorHtml(): Promise<string> {
  const result = await build({
    entryPoints: [main],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    logLevel: 'silent',
  });
  const script = result.outputFiles?.[0]?.text;
  if (!script) throw new Error('编辑器脚本构建失败');
  const css = fs.readFileSync(styles, 'utf8');
  return fs
    .readFileSync(template, 'utf8')
    .replace('/* EDITOR_CSS */', css)
    .replace('/* EDITOR_SCRIPT */', script.replaceAll('</script', '<\\/script'));
}

function currentText(): string {
  try {
    return fs.readFileSync(target, 'utf8');
  } catch {
    return JSON.stringify(DEFAULT_CHRONICLE_CONFIG, null, 2) + '\n';
  }
}

function json(res: http.ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function error(res: http.ServerResponse, status: number, message: string): void {
  json(res, status, { error: message });
}

function authorized(req: http.IncomingMessage): boolean {
  return req.headers['x-chronicle-token'] === token;
}

async function body(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBody) throw new Error('配置超过允许大小');
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function save(value: unknown): string {
  const config = parseChronicleConfig(value);
  const text = JSON.stringify(config, null, 2) + '\n';
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = target + '.tmp-' + process.pid;
  fs.writeFileSync(temporary, text, 'utf8');
  try {
    fs.renameSync(temporary, target);
  } catch (renameError) {
    fs.rmSync(temporary, { force: true });
    throw renameError;
  }
  return chronicleConfigHash(config);
}

function openBrowser(url: string): void {
  const command: [string, string[]] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  const child = spawn(command[0], command[1], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', () => undefined);
  child.unref();
}

const html = await editorHtml();
const server = http.createServer(async (req, res) => {
  if (!req.url) return error(res, 400, '缺少请求地址');
  const url = new URL(req.url, `http://127.0.0.1:${activePort}`);
  try {
    if (req.method === 'GET' && url.pathname === '/') {
      if (url.searchParams.get('token') !== token) return error(res, 403, '访问 token 不正确');
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(html);
      return;
    }
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname === '/api/config' && req.method === 'GET') {
      if (!authorized(req)) return error(res, 403, '访问 token 不正确');
      const text = currentText();
      const config = parseChronicleConfig(JSON.parse(text));
      return json(res, 200, {
        path: target,
        text,
        hash: chronicleConfigHash(config),
      });
    }
    if (url.pathname === '/api/config' && req.method === 'PUT') {
      if (!authorized(req)) return error(res, 403, '访问 token 不正确');
      const origin = req.headers.origin;
      if (origin && origin !== `http://127.0.0.1:${activePort}`) {
        return error(res, 403, '请求来源不正确');
      }
      if (req.headers['content-type'] !== 'application/json') {
        return error(res, 415, '只接受 application/json');
      }
      const value = await body(req);
      const hash = save(value);
      return json(res, 200, {
        savedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
        hash,
      });
    }
    error(res, 404, '未找到');
  } catch (cause) {
    error(res, 400, cause instanceof Error ? cause.message : String(cause));
  }
});

const requestedPort = Number(option('--port', '0'));
server.listen(Number.isSafeInteger(requestedPort) ? requestedPort : 0, '127.0.0.1', () => {
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('编辑器服务启动失败');
  activePort = address.port;
  const url = `http://127.0.0.1:${activePort}/?token=${token}`;
  console.log('世界志编辑器');
  console.log('目标文件: ' + target);
  console.log('地址: ' + url);
  console.log('按 Ctrl+C 停止。');
  if (!process.argv.includes('--no-open')) openBrowser(url);
});

server.on('error', (cause) => {
  console.error(cause.message);
  process.exitCode = 1;
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    process.exit(0);
  });
}

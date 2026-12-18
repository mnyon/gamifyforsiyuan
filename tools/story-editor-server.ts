import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { format, resolveConfig } from 'prettier';
import {
  parseStoryContent,
  storyAssetName,
} from '../src/features/story/application/ParseStoryContent.js';
import { rainyCafeGuests } from './story-editor/rainyCafeGuests.js';
import { storyAssetDirectory, storyAssets, storySource } from './story-source.js';

const host = '127.0.0.1';
const previewAssets = new Set([
  'story-rainy-cafe-room.png',
  'story-rainy-cafe-rain.png',
  ...rainyCafeGuests.map(({ portrait }) => portrait),
]);

function reply(
  res: ServerResponse,
  status: number,
  contentType: string,
  body: string | Buffer,
): void {
  res.writeHead(status, {
    'content-type': contentType,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  res.end(body);
}

function json(res: ServerResponse, status: number, value: unknown): void {
  reply(res, status, 'application/json; charset=utf-8', JSON.stringify(value));
}

function revision(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

async function readDraft(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > 1024 * 1024) throw new Error('故事配置超过 1 MiB');
    chunks.push(bytes);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function replaceSource(target: string, text: string): void {
  const temporary = target + '.tmp-' + randomBytes(8).toString('hex');
  try {
    writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' });
    renameSync(temporary, target);
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** Serves the authoring UI. The CLI passes the one checked-in content file. */
export async function startStoryEditor(target = storySource, port = 0) {
  const token = randomBytes(24).toString('hex');
  const formatOptions = { ...(await resolveConfig(storySource)), parser: 'json' };
  const html = readFileSync(new URL('./story-editor/index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('./story-editor/editor.css', import.meta.url), 'utf8');
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./story-editor/main.ts', import.meta.url))],
    bundle: true,
    write: false,
    target: 'es2022',
    platform: 'browser',
    loader: { '.css': 'text' },
  });
  const script = result.outputFiles[0].text;
  let origin = '';
  const server = createServer(async (req, res) => {
    try {
      if (!req.url || req.headers.host !== new URL(origin).host)
        return json(res, 403, { error: '请通过本地编辑器地址访问。' });
      const url = new URL(req.url, origin);
      if (req.method === 'GET') {
        if (url.pathname === '/') {
          if (url.searchParams.get('token') !== token)
            return json(res, 403, { error: '请使用启动命令给出的地址。' });
          return reply(res, 200, 'text/html; charset=utf-8', html);
        }
        if (url.pathname === '/editor.js')
          return reply(res, 200, 'text/javascript; charset=utf-8', script);
        if (url.pathname === '/editor.css') return reply(res, 200, 'text/css; charset=utf-8', css);
        const assetPrefix = '/plugins/gamify-for-siyuan/assets/';
        if (url.pathname.startsWith(assetPrefix)) {
          const name = url.pathname.slice(assetPrefix.length);
          if (previewAssets.has(name)) {
            const previewAsset = new URL(`./story-editor/assets/${name}`, import.meta.url);
            return reply(res, 200, 'image/png', readFileSync(previewAsset));
          }
          if (storyAssetName.test(name) && storyAssets().has(name))
            return reply(res, 200, 'image/png', readFileSync(path.join(storyAssetDirectory, name)));
        }
      }
      if (url.pathname !== '/api/story') return json(res, 404, { error: '未找到。' });
      if (
        req.headers['x-story-token'] !== token ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        return json(res, 403, { error: '请刷新编辑器并通过本地地址访问。' });
      if (req.method === 'GET') {
        const text = readFileSync(target, 'utf8');
        const content = parseStoryContent(JSON.parse(text));
        return json(res, 200, { content, assets: [...storyAssets()], revision: revision(text) });
      }
      if (req.method === 'PUT') {
        if (req.headers['content-type'] !== 'application/json')
          return json(res, 415, { error: '只接受 application/json。' });
        const draft = parseStoryContent(await readDraft(req), storyAssets());
        const text = await format(JSON.stringify(draft), formatOptions);
        const current = readFileSync(target, 'utf8');
        if (req.headers['if-match'] !== '"' + revision(current) + '"')
          return json(res, 409, { error: '源码已在别处修改。草稿仍在本页，请在另一页查看变更。' });
        replaceSource(target, text);
        return json(res, 200, { revision: revision(text) });
      }
      json(res, 405, { error: '此操作不可用。' });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : '无法读取或保存故事。' });
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('故事编辑器启动失败。');
  origin = `http://${host}:${address.port}`;
  return {
    url: `${origin}/?token=${token}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const editor = await startStoryEditor();
  console.log('故事编辑器 · 按 Ctrl+C 停止');
  console.log(editor.url);
  if (!process.argv.includes('--no-open')) {
    const command =
      process.platform === 'win32'
        ? ['rundll32.exe', 'url.dll,FileProtocolHandler', editor.url]
        : [process.platform === 'darwin' ? 'open' : 'xdg-open', editor.url];
    const browser = spawn(command[0], command.slice(1), {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    browser.on('error', () => undefined);
    browser.unref();
  }
}

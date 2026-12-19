import { spawn } from 'node:child_process';
import { createServer, type ServerResponse } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const host = '127.0.0.1';
const referenceRoot = path.resolve(
  fileURLToPath(new URL('../.local/art-references', import.meta.url)),
);
const assetRoot = path.resolve(fileURLToPath(new URL('../assets', import.meta.url)));
const imageExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp']);

function reply(res: ServerResponse, status: number, type: string, body: string | Buffer): void {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  res.end(body);
}

function listReferences(directory = referenceRoot, prefix = ''): string[] {
  if (!existsSync(directory)) return [];
  const entries: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory())
      entries.push(...listReferences(path.join(directory, entry.name), relative));
    else if (entry.isFile() && imageExtensions.has(path.extname(entry.name).toLowerCase()))
      entries.push(relative);
  }
  return entries.sort();
}

/** Serves the read-only character sheet preview; it never writes project files. */
export async function startCharacterPreview(port = 0) {
  const html = readFileSync(new URL('./character-preview/index.html', import.meta.url), 'utf8');
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./character-preview/main.ts', import.meta.url))],
    bundle: true,
    write: false,
    target: 'es2022',
    platform: 'browser',
    format: 'iife',
    loader: { '.css': 'text' },
  });
  const script = result.outputFiles[0]?.text;
  if (!script) throw new Error('角色设定预览构建失败。');
  let origin = '';
  const server = createServer((req, res) => {
    if (!req.url || req.headers.host !== new URL(origin).host)
      return reply(res, 403, 'text/plain; charset=utf-8', '请通过本地预览地址访问。');
    const url = new URL(req.url, origin);
    if (req.method === 'GET' && url.pathname === '/')
      return reply(res, 200, 'text/html; charset=utf-8', html);
    if (req.method === 'GET' && url.pathname === '/preview.js')
      return reply(res, 200, 'text/javascript; charset=utf-8', script);
    if (req.method === 'GET' && url.pathname === '/api/references')
      return reply(res, 200, 'application/json; charset=utf-8', JSON.stringify(listReferences()));
    if (req.method === 'GET' && url.pathname.startsWith('/references/')) {
      const relative = decodeURIComponent(url.pathname.slice('/references/'.length));
      const file = path.resolve(referenceRoot, relative);
      const extension = path.extname(file).toLowerCase();
      if (
        file === referenceRoot ||
        !file.startsWith(referenceRoot + path.sep) ||
        !imageExtensions.has(extension) ||
        !existsSync(file) ||
        !statSync(file).isFile()
      )
        return reply(res, 404, 'text/plain; charset=utf-8', '未找到参考图。');
      const type =
        extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg';
      return reply(res, 200, type, readFileSync(file));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/assets/')) {
      const relative = decodeURIComponent(url.pathname.slice('/assets/'.length));
      const file = path.resolve(assetRoot, relative);
      const extension = path.extname(file).toLowerCase();
      if (
        !file.startsWith(assetRoot + path.sep) ||
        !imageExtensions.has(extension) ||
        !existsSync(file) ||
        !statSync(file).isFile()
      )
        return reply(res, 404, 'text/plain; charset=utf-8', '未找到场景素材。');
      const type =
        extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg';
      return reply(res, 200, type, readFileSync(file));
    }
    return reply(res, 404, 'text/plain; charset=utf-8', '未找到。');
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('角色设定预览启动失败。');
  origin = `http://${host}:${address.port}`;
  return {
    url: `${origin}/`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const preview = await startCharacterPreview();
  console.log('角色设定预览 · 按 Ctrl+C 停止');
  console.log(preview.url);
  if (!process.argv.includes('--no-open')) {
    const command =
      process.platform === 'win32'
        ? ['rundll32.exe', 'url.dll,FileProtocolHandler', preview.url]
        : [process.platform === 'darwin' ? 'open' : 'xdg-open', preview.url];
    const browser = spawn(command[0]!, command.slice(1), {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    browser.on('error', () => undefined);
    browser.unref();
  }
}

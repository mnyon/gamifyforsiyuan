import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = path.resolve(here, '../..');
const bundle = await build({
  entryPoints: [path.join(here, 'studio.ts')],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2022',
  format: 'iife',
});
const template = fs.readFileSync(path.join(here, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(here, 'studio.css'), 'utf8');
const html = template
  .replace('/* styles */', () => css)
  .replace('/* studio */', () => bundle.outputFiles[0].text.replaceAll('</script', '<\\/script'));
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'echo-studio.html'), html);
fs.copyFileSync(path.join(here, 'example.json'), path.join(root, 'dist', 'after-rain.json'));
console.log('Built dist/echo-studio.html');

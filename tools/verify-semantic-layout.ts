// Browser verification for the semantic layout preview. Uses only fictional
// notes and local HTML; it never calls SiYuan or Habitica.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildSemanticPreview } from './semantic-layout-preview.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(
  process.env.GAMIFY_RENDER_NODE_MODULES
    ? path.join(process.env.GAMIFY_RENDER_NODE_MODULES, '_semantic.cjs')
    : import.meta.url,
);
const { chromium } = require('playwright-core') as typeof import('playwright-core');

const { html, svg, graph } = buildSemanticPreview();
const outputDirectory = path.join(root, 'dist/dev');
fs.mkdirSync(outputDirectory, { recursive: true });
const htmlPath = path.join(outputDirectory, 'semantic-layout.html');
fs.writeFileSync(htmlPath, html);
fs.writeFileSync(path.join(outputDirectory, 'semantic-layout.svg'), svg);

const browser = await chromium.launch({
  channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1000 },
    deviceScaleFactor: 1,
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setContent(html, { waitUntil: 'load' });
  const result = await page.evaluate(() => ({
    svgCount: document.querySelectorAll('.panel > svg').length,
    text: document.body.innerText,
    semanticSvg: Boolean(document.querySelector('svg[aria-label="语义优先布局预览"]')),
    currentMap: document.querySelectorAll('[data-page-id]').length > 0,
  }));
  assert.equal(result.svgCount, 3);
  assert.equal(result.semanticSvg, true);
  assert.equal(result.currentMap, true);
  const mainland = graph.continents.find((continent) => continent.regionIds.length > 1);
  assert.ok(mainland);
  assert.ok(result.text.includes(mainland.name));
  assert.match(result.text, /日记岛/);
  assert.match(result.text, /语义优先地图/);
  assert.ok(graph.continents.length >= 2);
  const map = page.locator('.panel.wide > svg');
  const labels = await map.locator('.map-label').evaluateAll((nodes: SVGTextElement[]) =>
    nodes.map((node) => {
      const { x, y, width, height } = node.getBBox();
      return { text: node.textContent, x, y, width, height };
    }),
  );
  assert.ok(labels.length > 1);
  for (const [index, first] of labels.entries()) {
    for (const second of labels.slice(index + 1)) {
      const overlap =
        first.x < second.x + second.width &&
        second.x < first.x + first.width &&
        first.y < second.y + second.height &&
        second.y < first.y + first.height;
      assert.ok(!overlap, `Map labels overlap: ${first.text} / ${second.text}`);
    }
  }
  await map.screenshot({ path: path.join(outputDirectory, 'semantic-atlas-after.png') });
  assert.deepEqual(errors, []);
  const screenshotPath = path.join(outputDirectory, 'semantic-layout.png');
  await page.screenshot({ path: screenshotPath, fullPage: true });
  console.log('Semantic layout preview passed');
  console.log('HTML: ' + htmlPath);
  console.log('PNG: ' + screenshotPath);
} finally {
  await browser.close();
}

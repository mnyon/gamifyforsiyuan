// Browser verification for the formal semantic-first MapPanel path. It uses a
// fictional SiYuan SQL surface and in-memory workspace stores.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { verifyMapViewport } from './verify-map-viewport.js';
import { verifyMapRegions, verifyZoomDiscovery } from './verify-map-regions.js';
import { verifyMapReadingRoute } from './verify-map-reading-route.js';
import { verifyMapEvolution } from './verify-map-evolution.js';
import { verifyIslandAtlas, verifyMapAtlas } from './verify-map-atlas.js';
import { verifyReadingCafe } from './verify-reading-cafe.js';
import { openHabiticaPanel } from './verify-reading-cafe/fixture.js';
import { verifyReadingMap, verifyGuidedRoute } from './verify-reading-map.js';
import { verifyConnectionOnboarding } from './verify-connection-onboarding.js';
import { verifyEmptyLibrary, verifySingleNoteLibrary } from './verify-story-small-library.js';
import { serveLibrary } from './verify-map-open/library.js';
import { mountMapHost } from './verify-map-open/host.js';
import { verifyMapHeader } from './verify-map-open/header.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(
  process.env.GAMIFY_RENDER_NODE_MODULES
    ? path.join(process.env.GAMIFY_RENDER_NODE_MODULES, '_map-open.cjs')
    : import.meta.url,
);
const { chromium } = require('playwright-core') as typeof import('playwright-core');
const code = fs.readFileSync(path.join(root, 'dist/dev/preview.js'), 'utf8');

const browser = await chromium.launch({
  channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 1000 },
    deviceScaleFactor: 1,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const { id, notebooks, pages, tags, links, sizes, incoming, setPageCount } =
    await serveLibrary(page);
  await mountMapHost(page, code);
  await page.evaluate(async () => {
    const view = (
      window as unknown as {
        __mapView: { mapPanel: { open(): Promise<void> } };
      }
    ).__mapView;
    await view.mapPanel.open();
  });
  const result = await page.evaluate(() => {
    const root = document.querySelector('#gamify-for-siyuan-view')?.shadowRoot;
    const layout = (window as unknown as { __mapLayout: () => unknown }).__mapLayout() as {
      regions?: unknown[];
    } | null;
    const writes = (window as unknown as { __mapWrites: Record<string, number> }).__mapWrites;
    const mode = (
      window as unknown as { __gamifyMapDev: { mapMode(): string } }
    ).__gamifyMapDev.mapMode();
    return {
      hasSvg: Boolean(root?.querySelector('.map-canvas > svg')),
      status: root?.querySelector<HTMLElement>('.map-status')?.textContent ?? '',
      layoutRegions: layout?.regions?.length ?? 0,
      writes,
      mode,
    };
  });
  assert.equal(result.hasSvg, true);
  assert.match(result.status, /已生成/);
  assert.ok(result.layoutRegions > 0);
  assert.ok(result.writes.seed >= 1);
  assert.ok(result.writes.layout >= 1);
  assert.ok(result.writes.cache >= 1);
  assert.equal(result.mode, 'semantic');
  assert.deepEqual(errors, []);
  await verifyMapHeader(page, root);
  await verifyMapViewport(browser, page, {
    previewDirectory: path.join(root, 'dist/dev'),
    survey: pages[1],
    writes: result.writes,
  });
  await page.locator('.map-panel [data-close]').click();
  await verifyReadingCafe(page, pages[0], path.join(root, 'dist/dev'));
  await openHabiticaPanel(page);
  await verifyReadingMap(page, path.join(root, 'dist/dev'));
  const mapLog = await page.evaluate(
    () => (window as unknown as { __gamifyMapLog?: string[] }).__gamifyMapLog?.join('\n') ?? '',
  );
  assert.ok(mapLog.length > 0);
  for (const privateValue of [
    ...notebooks,
    ...pages.flatMap((page) => [page.id, page.title, page.title.split(' ')[0]]),
  ]) {
    assert.equal(
      mapLog.includes(privateValue),
      false,
      'Map debug log exposed fictional notebook, page or title data',
    );
  }
  assert.doesNotMatch(
    mapLog,
    /"(?:pageId|title|meta|message|error|seed|digest)":/,
    'Map debug log exposed a non-whitelisted field',
  );

  assert.deepEqual(errors, []);
  const switchedMode = await page.evaluate(() => {
    (
      window as unknown as { __gamifyMapDev: { setMapMode(mode: string): void } }
    ).__gamifyMapDev.setMapMode('seed');
    return (
      window as unknown as { __gamifyMapDev: { mapMode(): string } }
    ).__gamifyMapDev.mapMode();
  });
  assert.equal(switchedMode, 'seed');
  setPageCount(0);
  await verifyEmptyLibrary(page);
  setPageCount(1);
  await verifySingleNoteLibrary(page, pages[0].id);
  const cacheWritesBefore = await page.evaluate(
    () => (window as unknown as { __mapWrites: { cache: number } }).__mapWrites.cache,
  );
  pages[0].updated = '20260301000000';
  await page.evaluate(
    (workspace) =>
      (window as unknown as { __remountMapView(key: string): void }).__remountMapView(workspace),
    'verify-content-only-map',
  );
  await page.locator('.map-toggle').click();
  await page
    .locator('.map-panel .map-status')
    .filter({ hasText: '正文变化不影响地图结构' })
    .waitFor();
  assert.equal(
    await page.evaluate(
      () => (window as unknown as { __mapWrites: { cache: number } }).__mapWrites.cache,
    ),
    cacheWritesBefore,
  );
  await page.locator('.map-panel [data-close]').click();
  pages[0].updated = '20260201000000';
  await verifyConnectionOnboarding(page);
  const regionalPages = Array.from({ length: 10 }, (_, index) => ({
    id: id(index + 11),
    box: notebooks[0],
    title: `潮汐手记 ${index + 1}`,
    path: `/港口 1/潮汐手记 ${index + 1}`,
    updated: '20260201000000',
  }));
  pages.push(...regionalPages);
  tags.push(...regionalPages.map(({ id }) => ({ id, tags: '["书库"]' })));
  const worldRoute = [pages[0].id, pages[3].id, pages[4].id, pages[5].id];
  const regionalRoute = regionalPages.slice(0, 4).map(({ id }) => id);
  for (const route of [worldRoute, regionalRoute]) {
    for (let index = 1; index < route.length; index++) {
      const source = route[index - 1];
      const target = route[index];
      if (!links.some((link) => link.source === source && link.target === target))
        links.push({ source, target, weight: 1, direct: 1 });
    }
  }
  setPageCount(pages.length);
  await verifyMapRegions(page, notebooks[0], path.join(root, 'dist/dev'));
  await page
    .locator('.map-panel')
    .getByRole('button', { name: '返回大陆总览', exact: true })
    .click();
  await verifyGuidedRoute(page, path.join(root, 'dist/dev'), worldRoute[0]);
  await verifyMapReadingRoute(page, {
    world: worldRoute,
    regional: regionalRoute,
    regionId: notebooks[0],
    previewDirectory: path.join(root, 'dist/dev'),
  });
  const addition = {
    id: id(21),
    box: notebooks[1],
    title: '东湾灯塔',
    path: '/东湾灯塔',
    updated: '20260301000000',
  };
  await verifyMapEvolution(
    page,
    () => {
      const target = pages[5].id;
      pages.push(addition);
      sizes.push({ id: addition.id, chars: 4000, body_blocks: 4, block_counts: '{"p":4}' });
      tags.push({ id: addition.id, tags: '["港口"]' });
      incoming.push({ id: addition.id, total: 12 });
      links.push({ source: addition.id, target, weight: 5, direct: 1 });
      setPageCount(pages.length);
    },
    addition.title,
    path.join(root, 'dist/dev'),
  );
  await verifyMapAtlas(page, path.join(root, 'dist/dev'));
  await verifyIslandAtlas(page, path.join(root, 'dist/dev'));
  for (let index = pages.length; index < 8417; index++) {
    const region = index % notebooks.length;
    pages.push({
      id: id(index + 25),
      box: notebooks[region],
      title: `巡游档案 ${index + 1}`,
      path: region === 0 ? `/港口 1/巡游档案 ${index + 1}` : `/巡游档案 ${index + 1}`,
      updated: '20260201000000',
    });
  }
  setPageCount(pages.length);
  await page.evaluate(() => Reflect.get(window, '__remountMapView')('verify-large-map-scroll'));
  await page.locator('.map-toggle').click();
  await page
    .locator('.map-status')
    .filter({ hasText: /^(已生成|已从缓存加载) · 8417 篇笔记/ })
    .waitFor();
  await verifyZoomDiscovery(page, notebooks[0], path.join(root, 'dist/dev/large-map-scroll.png'));
  assert.deepEqual(errors, []);
  console.log('Formal semantic map open passed');
  console.log('PNG: ' + path.join(root, 'dist/dev/formal-map.png'));

  await context.close();
} finally {
  await browser.close();
}

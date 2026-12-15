// Browser verification for the formal semantic-first MapPanel path. It uses a
// fictional SiYuan SQL surface and in-memory workspace stores.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { storyAssetName } from '../src/features/story/application/ParseStoryContent.js';
import { verifyStoryInMap } from './verify-story-in-map.js';
import { verifyReadingCafe } from './verify-reading-cafe.js';
import { verifyReadingMap } from './verify-reading-map.js';
import { verifyConnectionOnboarding } from './verify-connection-onboarding.js';
import { verifyEmptyLibrary, verifySingleNoteLibrary } from './verify-story-small-library.js';
import type { CafePresence } from '../src/features/story/domain/ReadingPresence.js';
import type {
  MapPresence,
  ReadingPresenceState,
} from '../src/features/story/domain/ReadingPresence.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(
  process.env.GAMIFY_RENDER_NODE_MODULES
    ? path.join(process.env.GAMIFY_RENDER_NODE_MODULES, '_map-open.cjs')
    : import.meta.url,
);
const { chromium } = require('playwright-core') as typeof import('playwright-core');
const code = fs.readFileSync(path.join(root, 'dist/dev/preview.js'), 'utf8');

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');
const notebooks = [id(101), id(102)];
const surveyTitle = '山地 北部航路踏勘與沿岸關口修訂記錄';
const pages = Array.from({ length: 6 }, (_, index) => {
  const pageId = id(index + 1);
  return {
    id: pageId,
    box: notebooks[index < 3 ? 0 : 1],
    title:
      index === 1
        ? surveyTitle
        : ['港口', '山地', '农田', '书库', '市场', '森林'][index] + ' ' + (index + 1),
    path: '/Page ' + (index + 1),
    updated: '20260201000000',
  };
});
const partnerAnchor = pages[2];
let pageCount = pages.length;
const sizes = pages.map((page) => ({
  id: page.id,
  chars: 200 + Number(page.id.slice(-1)) * 30,
  body_blocks: 4,
  block_counts: JSON.stringify({ p: 4 }),
}));
const tags = pages.map((page) => ({
  id: page.id,
  tags: JSON.stringify([page.title.split(' ')[0]]),
}));
const assets = pages.map((page) => ({ id: page.id, assets: '[]' }));
const incoming = pages.map((page, index) => ({ id: page.id, total: index }));
const regionReferences = [
  { source: notebooks[0], target: notebooks[1], total: 5 },
  { source: notebooks[1], target: notebooks[0], total: 2 },
  { source: notebooks[0], target: notebooks[0], total: 1 },
  { source: notebooks[1], target: notebooks[1], total: 1 },
];
const links = [
  { source: pages[0].id, target: pages[3].id, weight: 3, direct: 1 },
  { source: pages[3].id, target: pages[0].id, weight: 2, direct: 1 },
  { source: pages[1].id, target: pages[4].id, weight: 1, direct: 0 },
];

const sql = (stmt: string) => {
  const visiblePages = pages.slice(0, pageCount);
  const fullLibrary = pageCount === pages.length;
  if (stmt.includes('COUNT(*) AS pages')) {
    const updated = visiblePages.map((page) => page.updated).sort();
    return [
      {
        pages: visiblePages.length,
        updated_total: String(
          visiblePages.reduce((sum, page) => sum + Number(page.updated || 0), 0),
        ),
        updated_min: updated[0] ?? '',
        updated_max: updated.at(-1) ?? '',
        title_chars: 24,
        path_chars: 36,
        min_id: visiblePages[0]?.id ?? '',
        max_id: visiblePages.at(-1)?.id ?? '',
      },
    ];
  }
  if (stmt.includes('COUNT(*) AS total FROM spans') && !stmt.includes('json_group_array'))
    return [{ total: 6 }];
  if (stmt.includes('COUNT(*) AS total FROM assets') && !stmt.includes('json_group_array'))
    return [{ total: 0 }];
  if (stmt.includes('pairs.source_box')) return fullLibrary ? regionReferences : [];
  if (stmt.includes('SELECT id,box,content AS title')) {
    const cursor = /AND id>'([^']+)'/.exec(stmt)?.[1];
    return visiblePages
      .filter((page) => !cursor || page.id > cursor)
      .map((page) => ({
        id: page.id,
        box: page.box,
        title: page.title,
        hpath: page.path,
        storage_path:
          (fullLibrary && page.box === partnerAnchor.box && page.id !== partnerAnchor.id
            ? '/' + partnerAnchor.id
            : '') +
          '/' +
          page.id +
          '.sy',
        created: '20260101000000',
        updated: page.updated,
      }));
  }
  if (stmt.includes('SUM(chars)')) return sizes.slice(0, pageCount);
  if (stmt.includes('json_group_array(content) AS tags')) return tags.slice(0, pageCount);
  if (stmt.includes('json_group_array(json_object')) return assets.slice(0, pageCount);
  if (stmt.includes('SELECT t.root_id AS id,COUNT(*) AS total')) return fullLibrary ? incoming : [];
  if (stmt.includes('SELECT r.root_id AS source,t.root_id AS target'))
    return fullLibrary ? links : [];
  throw new Error('Unhandled fake SQL: ' + stmt);
};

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
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.isNavigationRequest()) {
      return route.fulfill({
        body: '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body></body></html>',
        contentType: 'text/html; charset=utf-8',
      });
    }
    const assetRoot = '/plugins/gamify-for-siyuan/assets/';
    const storyAsset = url.pathname.slice(assetRoot.length);
    if (url.pathname.startsWith(assetRoot) && storyAssetName.test(storyAsset)) {
      return route.fulfill({
        path: path.join(root, 'dist/gamify-for-siyuan/assets', storyAsset),
        contentType: 'image/png',
      });
    }
    if (url.pathname === '/api/notebook/lsNotebooks') {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          code: 0,
          data: {
            notebooks: notebooks.map((notebook, index) => ({
              id: notebook,
              name: 'Book ' + (index + 1),
              closed: false,
            })),
          },
        }),
      });
    }
    if (url.pathname === '/api/query/sql') {
      const body = request.postDataJSON() as { stmt: string };
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, data: sql(body.stmt) }),
      });
    }
    if (url.pathname === '/api/file/getFile') {
      return route.fulfill({ status: 202, body: '' });
    }
    if (url.pathname === '/api/file/putFile') {
      return route.fulfill({ contentType: 'application/json', body: '{"code":0}' });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    Reflect.set(globalThis, '__name', (value: unknown) => value);
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = 0x5e4a17c;
        return array;
      }
      return random(array);
    };
  });
  await page.goto('http://localhost:9876/');
  await page.evaluate(
    ({ code }) => {
      const lib = new Function('require', 'module', code + ';return GamifyPreview;')(
        () => ({ Plugin: class {} }),
        { exports: {} },
      ) as typeof import('../tests/fixtures/plugin-simulation/preview.js');
      let seed: number | null = null;
      let layout: unknown = null;
      let cached: unknown = null;
      const writes = { seed: 0, layout: 0, cache: 0 };
      const openedNotes: string[] = [];
      let canOpenNotes = true;
      let connectionAttempts = 0;
      let view: InstanceType<typeof lib.GamifyView> | undefined;
      let readingPresence: CafePresence | null = null;
      let readingMapMode = false;
      let readingMapPresences: Partial<Record<string, MapPresence>> = {};
      const fakeReadingDirector = {
        async resolveMap(pageIds: readonly string[]): Promise<ReadingPresenceState> {
          const allowed = new Set(pageIds);
          return {
            map: Object.fromEntries(
              Object.entries(readingMapPresences).filter(
                ([, presence]) => presence && allowed.has(presence.item.pageId),
              ),
            ),
            emotionalPageIds: [],
          } as ReadingPresenceState;
        },
        async consumeMap(characterId: string, pageId: string): Promise<void> {
          const current = readingMapPresences[characterId];
          if (!current || current.item.pageId !== pageId) return;
          readingMapPresences = {
            ...readingMapPresences,
            [characterId]: { ...current, consumedAt: Date.now() },
          };
        },
      };
      const mount = (storyWorkspace: string) =>
        new lib.GamifyView({
          css: lib.PLUGIN_CSS,
          coinSkinPreferences: new lib.CoinSkinPreferences('gamify-for-siyuan', 'verify-map'),
          story: new lib.Story(
            new lib.LocalStoryStore(storyWorkspace, localStorage, navigator.locks),
            lib.DEFAULT_STORY_CONTENT,
          ),
          resolveCafe: async () => readingPresence ?? undefined,
          readingDirector: readingMapMode ? fakeReadingDirector : undefined,
          onConnect: async ({ userId, token }) => {
            if (userId !== 'fictional-user-id' || token !== 'fictional-api-token') {
              throw new Error('浏览器测试收到意外的连接信息');
            }
            connectionAttempts++;
            if (connectionAttempts === 1) throw new Error('User ID 或 API Token 不正确');
            if (connectionAttempts === 2) throw new Error('暂时无法连接 Habitica，请稍后重试');
            const name = '演示旅人';
            view?.update({ state: lib.newProgress(), user: { profile: { name } } });
            return name;
          },
          onSound: () => {},
          onOpenNote: (pageId) => {
            if (!canOpenNotes) return false;
            const editor = document.querySelector<HTMLElement>('.protyle-wysiwyg');
            editor?.focus();
            openedNotes.push(pageId);
            return true;
          },
          onAdventureLoad: async () => {},
          onAdventureAction: async () => undefined,
          worldSeed: {
            read: async () => seed,
            write: async (value: number) => {
              seed = value;
              writes.seed++;
            },
          },
          worldLayout: {
            read: async () => layout as never,
            write: async (value: unknown) => {
              layout = value;
              writes.layout++;
            },
          },
          mapCache: {
            read: async () => cached,
            write: async (value: unknown) => {
              cached = value;
              writes.cache++;
            },
          },
        });
      function openView(storyWorkspace = 'verify-map') {
        view?.destroy();
        view = mount(storyWorkspace);
        view.update({ state: lib.newProgress() });
        view.open();
        return view;
      }
      Object.assign(window, {
        __mapView: openView(),
        __remountMapView: openView,
        __mapWrites: writes,
        __mapOpenedNotes: openedNotes,
        __allowMapNoteOpening: (allowed: boolean) => (canOpenNotes = allowed),
        __setReadingPresence: (value: CafePresence | null) => (readingPresence = value),
        __setReadingMapMode: (enabled: boolean) => (readingMapMode = enabled),
        __setReadingMapPresences: (value: Partial<Record<string, MapPresence>>) =>
          (readingMapPresences = value),
        __mapLayout: () => layout,
      });
    },
    { code },
  );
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
      hasSvg: Boolean(root?.querySelector('.map-canvas svg')),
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
  const screenshot = path.join(root, 'dist/dev/formal-map.png');
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  const townLabels = stage.locator('.map-label.map-label-town');
  const landmarks = stage.locator('.map-site');
  const trail = stage.locator('.map-road-trail').first();
  const hierarchy = stage.locator('.map-road-hierarchy').first();
  const drawing = stage.locator('.map-canvas > svg');
  const geometry = () =>
    drawing
      .locator('.map-ridge, .map-road, .map-hit')
      .evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
  const initialGeometry = await geometry();
  const legend = panel.locator('.map-legend');
  assert.ok((await landmarks.count()) > 0);
  assert.equal(await landmarks.first().isVisible(), false);
  assert.equal(await legend.locator('svg').isVisible(), false);
  await legend.locator('summary').click();
  const legendSvg = legend.locator('.map-legend-sheet');
  assert.ok(await legendSvg.isVisible());
  const illustration = await legendSvg
    .locator('use')
    .first()
    .evaluate((node) => {
      const box = (node as SVGUseElement).getBBox();
      return box.width > 0 && box.height > 0;
    });
  assert.ok(illustration, 'Legend symbols render after moving the legend into the panel');
  await legend.locator('summary').click();
  assert.ok((await townLabels.count()) > 0);
  assert.equal(await townLabels.first().isVisible(), false);
  assert.equal(await stage.getAttribute('data-map-detail'), 'overview');
  assert.equal(await trail.isVisible(), false);
  assert.equal(await hierarchy.isVisible(), false);
  assert.ok(await stage.locator('.map-label.map-label-city').first().isVisible());
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  const firstMapNote = stage.locator('.map-hit:focus');
  assert.equal(await firstMapNote.getAttribute('role'), 'button');
  assert.ok(await firstMapNote.getAttribute('aria-label'));
  const cityPageId = await firstMapNote.getAttribute('data-page-id');
  assert.ok(cityPageId);
  assert.equal(await firstMapNote.evaluate((marker) => marker.matches(':focus-visible')), true);
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => Reflect.get(window, '__mapOpenedNotes')), [
    cityPageId,
  ]);
  await panel.screenshot({ path: screenshot });
  await stage.locator(`.map-hit[data-page-id="${cityPageId}"] > circle`).first().click();
  await page.waitForFunction(
    (id) =>
      Reflect.get(window, '__mapOpenedNotes').filter((value: string) => value === id).length === 2,
    cityPageId,
  );

  const zoomIn = stage.locator('[data-zoom-in]');
  await zoomIn.click();
  await zoomIn.click();
  assert.ok(await townLabels.first().isVisible());
  assert.ok(await landmarks.first().isVisible());
  assert.equal(await stage.getAttribute('data-map-detail'), 'local');
  assert.ok(await trail.isVisible());
  assert.equal(await hierarchy.isVisible(), false);
  const surveyMarker = stage.locator(`.map-hit:not(.map-site)[data-page-id="${pages[1].id}"]`);
  assert.equal(await surveyMarker.getAttribute('aria-label'), surveyTitle);
  assert.deepEqual(await geometry(), initialGeometry);
  await stage.focus();
  await page.keyboard.press('ArrowLeft');
  const site = stage.locator('.map-site:focus');
  const sitePageId = await site.getAttribute('data-page-id');
  assert.ok(sitePageId);
  await page.keyboard.press('Space');
  assert.deepEqual(await page.evaluate(() => Reflect.get(window, '__mapOpenedNotes')), [
    cityPageId,
    cityPageId,
    sitePageId,
  ]);
  await stage.screenshot({ path: path.join(root, 'dist/dev/formal-map-zoom.png') });
  await stage.locator('[data-zoom-out]').click();
  await stage.locator('[data-zoom-out]').click();
  assert.equal(await townLabels.first().isVisible(), false);

  await panel.locator('[data-fullscreen]').click();
  await townLabels.first().waitFor({ state: 'visible' });
  assert.equal(await stage.getAttribute('data-map-detail'), 'full');
  assert.ok(await hierarchy.isVisible());
  assert.deepEqual(await geometry(), initialGeometry);
  assert.deepEqual(await page.evaluate(() => Reflect.get(window, '__mapWrites')), result.writes);
  assert.ok(await legendSvg.isVisible());
  const stageBox = await stage.boundingBox();
  const legendBox = await legendSvg.boundingBox();
  assert.ok(stageBox && legendBox && legendBox.y >= stageBox.y + stageBox.height);
  await surveyMarker.locator('circle').first().hover();
  assert.equal(await panel.locator('.map-tooltip strong').textContent(), surveyTitle);
  await panel.locator('[data-export-image]').hover();
  await panel.screenshot({ path: path.join(root, 'dist/dev/formal-map-fullscreen.png') });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.locator('[data-export-image]').click(),
  ]);
  const downloadPath = await download.path();
  assert.ok(downloadPath);
  const exported = fs.readFileSync(downloadPath, 'utf8');
  assert.equal(download.suggestedFilename(), 'note-world-large.svg');
  assert.match(exported, /<svg[^>]+width="1280"[^>]+data-map-height="800"/);
  const placement = /height="(\d+)" viewBox="0 0 \d+ \d+" data-map-height="(\d+)"/.exec(exported);
  assert.ok(placement && Number(placement[1]) > Number(placement[2]));
  assert.match(
    exported,
    new RegExp(`class="map-legend-sheet" x="8" y="${Number(placement[2]) + 4}"`),
  );
  assert.doesNotMatch(exported, /map-story-marker/);
  const exportPath = path.join(root, 'dist/dev/formal-map-export.svg');
  fs.writeFileSync(exportPath, exported);
  const exportPage = await browser.newPage({ viewport: { width: 1296, height: 1100 } });
  try {
    await exportPage.goto(pathToFileURL(exportPath).href);
    const exportMap = exportPage.locator('svg[data-map-height]');
    assert.ok(await exportMap.locator('text.map-label-city').first().isVisible());
    assert.ok(await exportMap.locator('text.map-label-town').first().isVisible());
    assert.ok(await exportMap.locator('.map-site').first().isVisible());
    const labelBounds = await exportMap
      .locator('.map-label')
      .evaluateAll((labels: SVGTextElement[]) =>
        labels.map((label) => {
          const { x, y, width, height } = label.getBBox();
          return { x, y, width, height };
        }),
      );
    for (const [index, { x, y, width, height }] of labelBounds.entries()) {
      assert.ok(x >= 8 && y >= 8 && x + width <= 1272 && y + height <= 792);
      assert.ok(
        labelBounds
          .slice(index + 1)
          .every(
            (other) =>
              x + width <= other.x ||
              other.x + other.width <= x ||
              y + height <= other.y ||
              other.y + other.height <= y,
          ),
        'Standalone map labels keep separate space',
      );
    }
    await exportMap.screenshot({ path: path.join(root, 'dist/dev/formal-map-export.png') });
  } finally {
    await exportPage.close();
  }
  await verifyStoryInMap(page, {
    pages,
    notebooks,
    partnerAnchor,
    previewDirectory: path.join(root, 'dist/dev'),
  });
  await verifyReadingCafe(page, pages[0], path.join(root, 'dist/dev'));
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
  pageCount = 0;
  await verifyEmptyLibrary(page);
  pageCount = 1;
  await verifySingleNoteLibrary(page, pages[0]);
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
  assert.deepEqual(errors, []);
  console.log('Formal semantic map open passed');
  console.log('PNG: ' + screenshot);
  await context.close();
} finally {
  await browser.close();
}

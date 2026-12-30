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
import { verifyReadingMap, verifyGuidedRoute } from './verify-reading-map.js';
import { verifyConnectionOnboarding } from './verify-connection-onboarding.js';
import { verifyEmptyLibrary, verifySingleNoteLibrary } from './verify-story-small-library.js';
import type {
  CafePresence,
  ReadingPresenceState,
} from '../src/features/story/domain/ReadingPresence.js';
import type { ReadingCharacterId } from '../src/features/story/domain/ReadingTypes.js';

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
const firstNotebookParent = pages[2];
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
    const limit = Number(/LIMIT (\d+)/.exec(stmt)?.[1] ?? visiblePages.length);
    return visiblePages
      .filter((page) => !cursor || page.id > cursor)
      .slice(0, limit)
      .map((page) => ({
        id: page.id,
        box: page.box,
        title: page.title,
        hpath: page.path,
        storage_path:
          (page.path.startsWith('/港口 1/')
            ? '/' + pages[0].id
            : fullLibrary &&
                page.box === firstNotebookParent.box &&
                page.id !== firstNotebookParent.id
              ? '/' + firstNotebookParent.id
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
  if (stmt.includes('SELECT DISTINCT root_id AS id,content AS tag'))
    return tags
      .filter(({ id }) => stmt.includes(`'${id}'`))
      .map(({ id, tags }) => ({ id, tag: JSON.parse(tags)[0] }));
  if (stmt.includes('json_group_array(json_object')) return assets.slice(0, pageCount);
  if (stmt.includes('SELECT t.root_id AS id,COUNT(*) AS total')) return fullLibrary ? incoming : [];
  if (stmt.includes('SELECT r.root_id AS source,t.root_id AS target')) {
    const scoped = new Set(
      [...stmt.matchAll(/'([\d]{14}-[a-z0-9]{7})'/g)].map((match) => match[1]),
    );
    return fullLibrary
      ? links.filter(({ source, target }) => scoped.has(source) && scoped.has(target))
      : [];
  }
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
      let noticeEdits: InstanceType<typeof lib.EditTracker> | undefined;
      let readingPresence: CafePresence | null = null;
      let cafePages: Record<string, { title: string; text: string }> = {};
      let cafeMapReasonEnabled = false;
      let pendingCafeLoads: ((value: CafePresence) => void)[] | undefined;
      let failReadingConsumption = false;
      let readingMapPresences: ReadingPresenceState['map'] = {};
      const fakeReadingDirector = {
        async resolveMap(pageIds?: readonly string[]): Promise<ReadingPresenceState> {
          const current = readingMapPresences['cafe-regular'];
          return {
            map:
              current && (!pageIds || pageIds.includes(current.item.pageId))
                ? { 'cafe-regular': current }
                : {},
            emotionalPageIds: [],
          };
        },
        async consumeMap(characterId: ReadingCharacterId, pageId: string): Promise<void> {
          if (failReadingConsumption) throw new Error('Fictional storage failure');
          const current = readingMapPresences[characterId];
          if (!current || current.item.pageId !== pageId) return;
          readingMapPresences = {
            ...readingMapPresences,
            [characterId]: { ...current, consumedAt: Date.now() },
          };
        },
      };
      const mount = (storyWorkspace: string) => {
        const cafeJournal = new lib.LocalCafeJournal(storyWorkspace, localStorage, navigator.locks);
        const cafeMemory = new lib.LocalCafeMemory(storyWorkspace, localStorage, navigator.locks);
        const cafeReactionLog = new lib.LocalCafeReactionLog(
          storyWorkspace,
          localStorage,
          navigator.locks,
        );
        const cafePreferences = new lib.LocalCafePreferences(
          storyWorkspace,
          localStorage,
          navigator.locks,
        );
        const cafeNotice = new lib.LocalCafeNotice(storyWorkspace, localStorage, navigator.locks);
        const noticeTracker = new lib.CafeNoticeTracker({
          store: cafeNotice,
          newId: () => 'verify-edit-notice',
        });
        const noticeFlow = new lib.CafeNoticeFlow(
          {
            now: Date.now,
            report: (error) => {
              throw error;
            },
            get view() {
              return view;
            },
          },
          { read: lib.emptyReadingState, update: async () => {} },
          noticeTracker,
          cafeMemory,
        );
        noticeEdits = new lib.EditTracker({
          lookup: async () => [],
          onEdit: (edits) => noticeFlow.recordEdits('page-rain', edits),
        });
        noticeEdits.start();
        const cafePageReader = {
          read: async (pageIds: readonly string[]) =>
            pageIds.flatMap((pageId) => {
              const page = cafePages[pageId];
              return page ? [{ pageId, title: page.title, text: page.text }] : [];
            }),
        };
        const cafeNarrator = cafeMapReasonEnabled
          ? new lib.CafeMapNarrator({
              memories: cafeMemory,
              preferences: cafePreferences,
              pages: cafePageReader,
              lines: new lib.LocalCafeMapLines(storyWorkspace, localStorage, navigator.locks),
              reason: async ({ title }) => `我在这页停了一会儿，因为「${title}」让我想起了雨。`,
            })
          : undefined;
        lib.createCafeExportApi({
          journal: cafeJournal,
          memory: cafeMemory,
          traces: cafeReactionLog,
          preferences: cafePreferences,
          version: '0.11.0',
          testMode: true,
        });
        return new lib.GamifyView({
          css: lib.PLUGIN_CSS,
          coinSkinPreferences: new lib.CoinSkinPreferences('gamify-for-siyuan', 'verify-map'),
          story: new lib.Story(
            new lib.LocalStoryStore(storyWorkspace, localStorage, navigator.locks),
            lib.DEFAULT_STORY_CONTENT,
          ),
          cafeJournal,
          cafeMemory,
          cafeReactionLog,
          cafePreferences,
          cafeNotice,
          cafePageReader,
          cafeReadingWindow: () => Object.keys(cafePages),
          cafeNarrator,
          resolveCafe: () =>
            pendingCafeLoads
              ? new Promise<CafePresence>((resolve) => pendingCafeLoads?.push(resolve))
              : Promise.resolve(
                  readingPresence ?? {
                    slotKey: '2026-12-13:dawn',
                    characterId: 'cafe-regular',
                    item: null,
                    selectedAt: 1,
                    forced: false,
                  },
                ),
          readingDirector: fakeReadingDirector,
          onConnect: async ({ userId, token }) => {
            if (
              userId !== '11111111-1111-4111-8111-111111111111' ||
              token !== '22222222-2222-4222-8222-222222222222'
            ) {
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
      };
      function openView(storyWorkspace = 'verify-map') {
        noticeEdits?.stop();
        view?.destroy();
        view = mount(storyWorkspace);
        view.update({ state: lib.newProgress() });
        view.open();
        return view;
      }
      Object.assign(window, {
        __mapView: openView(),
        __remountMapView: openView,
        __refreshSky: (hour?: number) =>
          view?.sky.refresh(hour === undefined ? new Date() : new Date(2026, 11, 16, hour)),
        __mapWrites: writes,
        __mapOpenedNotes: openedNotes,
        __allowMapNoteOpening: (allowed: boolean) => (canOpenNotes = allowed),
        __setReadingPresence: (value: CafePresence | null) => (readingPresence = value),
        __setCafePages: (value: Record<string, { title: string; text: string }>) =>
          (cafePages = value),
        __setCafeMapReason: (enabled: boolean) => (cafeMapReasonEnabled = enabled),
        __deliverCafeNotice: (text: string, expression = 'looking-room') =>
          view?.cafeNoticeUi?.deliver({ text, expression }),
        __refreshCafeNotice: () => view?.cafeNoticeUi?.refresh(),
        __deferCafeLoads: (enabled: boolean) => (pendingCafeLoads = enabled ? [] : undefined),
        __pendingCafeLoadCount: () => pendingCafeLoads?.length ?? 0,
        __resolveCafeLoad: (index: number, value: CafePresence) =>
          pendingCafeLoads?.[index]?.(value),
        __failReadingConsumption: (enabled: boolean) => (failReadingConsumption = enabled),
        __setReadingMapPresences: (value: ReadingPresenceState['map']) =>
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
  await verifyMapHeader();
  await verifyMapViewport(browser, page, {
    previewDirectory: path.join(root, 'dist/dev'),
    survey: pages[1],
    writes: result.writes,
  });
  await page.locator('.map-panel [data-close]').click();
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
  pageCount = pages.length;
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
      pageCount = pages.length;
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
  pageCount = pages.length;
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

  async function verifyMapHeader() {
    const panel = page.locator('.map-panel');
    const host = page.locator('#gamify-for-siyuan-view');
    const header = panel.locator('.map-head');
    await page.setViewportSize({ width: 320, height: 720 });
    await host.evaluate(async (element) => {
      element.classList.add('mobile');
      (element as HTMLElement).dataset.theme = 'light';
      const card = element.shadowRoot?.querySelector('.card');
      await Promise.allSettled(card?.getAnimations().map((animation) => animation.finished) ?? []);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    });
    try {
      const fits = await header.evaluate((row) => {
        const [back, title, fullscreen, more] = [...row.children].map((element) =>
          element.getBoundingClientRect(),
        );
        return (
          row.scrollWidth <= row.clientWidth &&
          back.right <= title.left &&
          title.right <= fullscreen.left &&
          fullscreen.right <= more.left &&
          row.querySelector('h3')!.scrollWidth <= title.width &&
          (['[data-close]', '[data-fullscreen]', 'summary'] as const).every((selector) => {
            const { width, height } = row.querySelector(selector)!.getBoundingClientRect();
            return width >= 44 && height >= 44;
          })
        );
      });
      assert.ok(fits, 'One-line map header and touch targets fit at 320px');
      const reference = panel.locator('.map-reference-actions');
      const legend = reference.locator('summary');
      const atlas = reference.locator('[data-open-atlas]');
      const [legendBox, atlasBox] = await Promise.all([legend.boundingBox(), atlas.boundingBox()]);
      assert.ok(
        legendBox && atlasBox && Math.abs(legendBox.y - atlasBox.y) < 0.5,
        'Reference actions share one row',
      );
      assert.ok(legendBox.x + legendBox.width < atlasBox.x, 'Reference targets do not overlap');
      for (const target of [
        legend,
        atlas,
        panel.locator('[data-region-index]'),
        ...(await panel.locator('.map-zoom button').all()),
      ]) {
        const box = await target.boundingBox();
        assert.ok(
          box && box.width + 0.5 >= 44 && box.height + 0.5 >= 44,
          'Map touch target is at least 44px',
        );
      }
      await legend.click();
      assert.ok(await reference.locator('.map-legend-content svg').isVisible());
      assert.ok(await atlas.isVisible());
      await legend.click();
      await panel.screenshot({
        path: path.join(root, 'dist/dev/formal-map-mobile-light.png'),
        animations: 'disabled',
      });
    } finally {
      await host.evaluate((element) => {
        element.classList.remove('mobile');
        delete (element as HTMLElement).dataset.theme;
      });
      await page.setViewportSize({ width: 1280, height: 1000 });
    }
  }
  await context.close();
} finally {
  await browser.close();
}

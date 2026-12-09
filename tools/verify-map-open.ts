// Browser verification for the formal semantic-first MapPanel path. It uses a
// fictional SiYuan SQL surface and in-memory workspace stores.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { storyAssetName } from '../src/features/story/application/ParseStoryContent.js';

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
const pages = Array.from({ length: 6 }, (_, index) => {
  const pageId = id(index + 1);
  return {
    id: pageId,
    box: notebooks[index < 3 ? 0 : 1],
    title: ['港口', '山地', '农田', '书库', '市场', '森林'][index] + ' ' + (index + 1),
    path: '/Page ' + (index + 1),
    updated: '20260201000000',
  };
});
const partnerAnchor = pages[2];
const ids = pages.map((page) => page.id).join('|');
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
  if (stmt.includes('COUNT(*) AS pages')) {
    return [
      {
        pages: pages.length,
        updated_total: '12012012000000',
        updated_min: '20260201000000',
        updated_max: '20260201000000',
        title_chars: 24,
        path_chars: 36,
        tag_entries: 6,
        asset_entries: 0,
        ids,
      },
    ];
  }
  if (stmt.includes('pairs.source_box')) return regionReferences;
  if (stmt.includes('SELECT id,box,content AS title')) {
    const cursor = /AND id>'([^']+)'/.exec(stmt)?.[1];
    return pages
      .filter((page) => !cursor || page.id > cursor)
      .map((page) => ({
        id: page.id,
        box: page.box,
        title: page.title,
        hpath: page.path,
        storage_path:
          (page.box === partnerAnchor.box && page.id !== partnerAnchor.id
            ? '/' + partnerAnchor.id
            : '') +
          '/' +
          page.id +
          '.sy',
        created: '20260101000000',
        updated: page.updated,
      }));
  }
  if (stmt.includes('SUM(chars)')) return sizes;
  if (stmt.includes('json_group_array(content) AS tags')) return tags;
  if (stmt.includes('json_group_array(json_object')) return assets;
  if (stmt.includes('SELECT t.root_id AS id,COUNT(*) AS total')) return incoming;
  if (stmt.includes('SELECT r.root_id AS source,t.root_id AS target')) return links;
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
  await page.addInitScript('globalThis.__name = value => value;');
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
      const mount = (storyWorkspace: string) =>
        new lib.GamifyView({
          css: lib.PLUGIN_CSS,
          coinSkinPreferences: new lib.CoinSkinPreferences('gamify-for-siyuan', 'verify-map'),
          story: new lib.Story(
            new lib.LocalStoryStore(storyWorkspace, localStorage, navigator.locks),
            lib.DEFAULT_STORY_CONTENT,
          ),
          onConnect: async () => {},
          onSound: () => {},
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
      let view: ReturnType<typeof mount> | undefined;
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
  assert.ok(await stage.locator('.map-label.map-label-city').first().isVisible());
  await panel.screenshot({ path: screenshot });

  const zoomIn = stage.locator('[data-zoom-in]');
  await zoomIn.click();
  await zoomIn.click();
  assert.ok(await townLabels.first().isVisible());
  assert.ok(await landmarks.first().isVisible());
  await stage.screenshot({ path: path.join(root, 'dist/dev/formal-map-zoom.png') });
  await stage.locator('[data-zoom-out]').click();
  await stage.locator('[data-zoom-out]').click();
  assert.equal(await townLabels.first().isVisible(), false);

  await panel.locator('[data-fullscreen]').click();
  await townLabels.first().waitFor({ state: 'visible' });
  assert.ok(await legendSvg.isVisible());
  const stageBox = await stage.boundingBox();
  const legendBox = await legendSvg.boundingBox();
  assert.ok(stageBox && legendBox && legendBox.y >= stageBox.y + stageBox.height);
  await panel.screenshot({ path: path.join(root, 'dist/dev/formal-map-fullscreen.png') });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.locator('[data-export-image]').click(),
  ]);
  const downloadPath = await download.path();
  assert.ok(downloadPath);
  const exported = fs.readFileSync(downloadPath, 'utf8');
  const placement = /height="(\d+)" viewBox="0 0 \d+ \d+" data-map-height="(\d+)"/.exec(exported);
  assert.ok(placement && Number(placement[1]) > Number(placement[2]));
  assert.match(
    exported,
    new RegExp(`class="map-legend-sheet" x="8" y="${Number(placement[2]) + 4}"`),
  );
  assert.doesNotMatch(exported, /map-story-marker/);
  const lamp = page.getByRole('button', { name: '进入咖啡屋' });
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  const regular = room.getByRole('button', { name: '和窗边的常客交谈' });
  const sheep = room.getByRole('button', { name: '和羊女士交谈' });
  const secondCup = room.locator('.story-prop[src$="story-second-cup.png"]');
  await lamp.click();
  assert.equal(await sheep.count(), 0);
  await regular.click();
  await room.getByText('这边还有个空位。').waitFor();
  assert.match((await regular.locator('img').getAttribute('src')) ?? '', /story-regular-looking/);
  await room.getByRole('button', { name: '再坐一会儿' }).click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '收起对话' }).click();
  assert.equal(await secondCup.count(), 0);
  await regular.click();
  await room.getByText('这边还有个空位。').waitFor();
  await room
    .locator('img')
    .evaluateAll((images) =>
      Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
    );
  await room.screenshot({ path: path.join(root, 'dist/dev/story-cafe-first.png') });
  await room.getByRole('button', { name: '出门' }).click();
  const avatar = stage.getByRole('button', { name: '查看羊女士' });
  const marker = stage.locator('[data-story-visitor="map-visitor"]');
  const partnerAvatar = stage.getByRole('button', { name: '查看旅伴' });
  const partnerMarker = stage.locator('[data-story-visitor="trail-partner"]');
  const partner = room.getByRole('button', { name: '和旅伴交谈' });
  const strongestPage = pages.at(-1)!;
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  await avatar.locator('img').evaluate((image: HTMLImageElement) => image.decode());
  await avatar.click();
  await panel.getByText(`好几处引用都指向「${strongestPage.title}」。`, { exact: false }).waitFor();
  const startingPage = panel.getByRole('combobox', { name: '选一篇起点笔记' });
  assert.equal(await startingPage.inputValue(), strongestPage.id);
  assert.equal(await partnerMarker.getAttribute('data-anchor-page-id'), partnerAnchor.id);
  await partnerAvatar.click();
  await panel.getByText(`我走到「${partnerAnchor.title}」`, { exact: false }).waitFor();
  assert.equal(await avatar.getAttribute('aria-expanded'), 'false');
  assert.equal(await partnerAvatar.getAttribute('aria-expanded'), 'true');
  assert.equal(await startingPage.inputValue(), partnerAnchor.id);
  await panel.getByRole('button', { name: '就从这页开始' }).click();
  await panel.getByText('好，我记住这条路了。', { exact: false }).waitFor();
  await avatar.click();
  assert.equal(await startingPage.inputValue(), strongestPage.id);
  await panel.getByRole('button', { name: '就从这页开始' }).click();
  await panel.getByText('好，就从这一页开始。等你想歇歇了，到屋里找我。').waitFor();
  const setNotebooks = (notebookIds: string[]) =>
    page.evaluate((ids) => {
      (
        window as unknown as { __gamifyMapDev: { setFilters(notebooks: string[]): void } }
      ).__gamifyMapDev.setFilters(ids);
    }, notebookIds);
  await setNotebooks([notebooks[0]]);
  await panel.locator('.map-status').filter({ hasText: '3 篇笔记' }).waitFor();
  assert.equal(await avatar.count(), 0);
  assert.equal(await partnerMarker.getAttribute('data-anchor-page-id'), partnerAnchor.id);
  await setNotebooks([notebooks[1]]);
  await avatar.waitFor();
  assert.equal(await partnerAvatar.count(), 0);
  await setNotebooks(notebooks);
  await avatar.waitFor();
  await partnerAvatar.waitFor();
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  // Regenerate through the full open path so it saves a fresh fingerprint cache entry.
  await page.evaluate(async () => {
    const { mapPanel } = (
      window as unknown as { __mapView: { mapPanel: { open(force: boolean): Promise<void> } } }
    ).__mapView;
    await mapPanel.open(true);
  });
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  await panel.locator('[data-fullscreen]').click();
  await panel.locator('[data-close]').click();
  await page.locator('.map-toggle').click();
  await avatar.click();
  await panel.getByText('我还记得我们挑的那一页。待会儿到屋里坐吧。').waitFor();
  await panel.locator('[data-close]').click();

  await page.evaluate(() => {
    const editable = document.createElement('div');
    editable.className = 'protyle-wysiwyg';
    editable.contentEditable = 'true';
    editable.textContent = '一段未完成的笔记';
    document.body.append(editable);
    editable.focus();
    document.getSelection()?.selectAllChildren(editable);
  });
  await lamp.click();
  await partner.click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '我把那一页理顺了' }).click();
  await room.getByText('嗯，走过一段了。下次碰到岔路，我还跟你走。').waitFor();
  await sheep.click();
  await sheep.locator('img').evaluate((image: HTMLImageElement) => image.decode());
  assert.match((await sheep.locator('img').getAttribute('src')) ?? '', /story-sheep-seated/);
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '收起对话' }).click();
  await sheep.click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '我理好了' }).click();
  await room.getByText('理出来了呀。好，我把这页的书签夹好。来坐吧。').waitFor();
  assert.match((await sheep.locator('img').getAttribute('src')) ?? '', /story-sheep-smiling/);
  await sheep.locator('img').evaluate((image: HTMLImageElement) => image.decode());
  await room.screenshot({ path: path.join(root, 'dist/dev/story-sheep-room.png') });
  await page.keyboard.press('Escape');
  assert.ok(await room.isVisible());
  await page.keyboard.press('Escape');
  await room.waitFor({ state: 'hidden' });
  await page.waitForFunction(
    () =>
      document.activeElement?.classList.contains('protyle-wysiwyg') &&
      document.getSelection()?.toString() === '一段未完成的笔记',
  );
  await page.evaluate(() => (window as unknown as { __remountMapView(): void }).__remountMapView());
  await page.locator('.map-toggle').click();
  await panel.locator('.map-status').filter({ hasText: '已从缓存加载' }).waitFor();
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  await avatar.click();
  await panel.getByText('我还记得我们挑的那一页。待会儿到屋里坐吧。').waitFor();
  await panel.locator('[data-close]').click();
  await lamp.click();
  await partner.click();
  await room.getByText('刚才路过那一页', { exact: false }).waitFor();
  await room.getByRole('button', { name: '收起对话' }).click();
  await sheep.click();
  await room.getByText('那一页我记得。今天先歇一会儿？我给你留了个位子。').waitFor();
  await room.getByRole('button', { name: '收起对话' }).click();
  await regular.click();
  await room.getByText('这边还有个空位。').waitFor();
  await room.getByRole('button', { name: '再坐一会儿' }).click();
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByRole('button', { name: '那就再等一盏灯' }).click();
  await room.getByText('嗯。下次你来，这个位子也留给你。').waitFor();
  assert.equal(await secondCup.count(), 0);
  await room.getByRole('button', { name: '出门' }).click();
  await page.evaluate(() => (window as unknown as { __remountMapView(): void }).__remountMapView());
  await lamp.click();
  await secondCup.waitFor({ state: 'visible' });
  assert.match((await regular.locator('img').getAttribute('src')) ?? '', /story-regular-smiling/);
  await regular.click();
  await room.getByText('还是坐这儿吗？').waitFor();
  await room
    .locator('img')
    .evaluateAll((images) =>
      Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
    );
  await room.screenshot({ path: path.join(root, 'dist/dev/story-cafe-reunion.png') });
  await page.setViewportSize({ width: 390, height: 740 });
  await room.getByRole('button', { name: '继续' }).click();
  await room.getByText('我多拿了一个杯子。刚才在想，要是你正好来了呢。').waitFor();
  const narrowRoom = await room.boundingBox();
  assert.ok(narrowRoom && narrowRoom.x >= 0 && narrowRoom.x + narrowRoom.width <= 390);
  await room.screenshot({ path: path.join(root, 'dist/dev/story-cafe-narrow.png') });
  await room.getByRole('button', { name: '出门' }).click();

  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.evaluate(() =>
    (window as unknown as { __remountMapView(workspace: string): void }).__remountMapView(
      'verify-map-sheep-first',
    ),
  );
  await page.locator('.map-toggle').click();
  await avatar.click();
  await panel.getByRole('button', { name: '就从这页开始' }).click();
  await panel.getByText('好，就从这一页开始。等你想歇歇了，到屋里找我。').waitFor();
  await panel.locator('[data-close]').click();
  await lamp.click();
  assert.equal(await partner.count(), 0);
  await sheep.click();
  await room.getByText('我把本子带进来了。外头那条路，我还记得。').waitFor();
  await room.getByRole('button', { name: '收起对话' }).click();
  await regular.click();
  await room.getByText('这边还有个空位。').waitFor();
  assert.equal(await secondCup.count(), 0);
  await room.getByRole('button', { name: '出门' }).click();

  // A remembered anchor can be shared even when the roles use different placement signals.
  await page.evaluate((anchorPageId) => {
    localStorage.setItem(
      'verify-map-shared-anchor:story',
      JSON.stringify({
        version: 3,
        encounters: {
          'trail-partner': { anchorPageId, pageId: anchorPageId, reported: false },
        },
        completedConversations: [],
      }),
    );
    (window as unknown as { __remountMapView(workspace: string): void }).__remountMapView(
      'verify-map-shared-anchor',
    );
  }, strongestPage.id);
  await page.locator('.map-toggle').click();
  assert.equal(await marker.getAttribute('data-anchor-page-id'), strongestPage.id);
  assert.equal(await partnerMarker.getAttribute('data-anchor-page-id'), strongestPage.id);
  assert.notEqual(await marker.getAttribute('y'), await partnerMarker.getAttribute('y'));
  await partnerAvatar.click();
  await panel.getByText('我们挑的路还在这儿。想歇脚的话，我在屋里。').waitFor();
  await avatar.click();
  await panel.getByText(`好几处引用都指向「${strongestPage.title}」。`, { exact: false }).waitFor();
  await panel.locator('[data-close]').click();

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
  console.log('Formal semantic map open passed');
  console.log('PNG: ' + screenshot);
  await context.close();
} finally {
  await browser.close();
}

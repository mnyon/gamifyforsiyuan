import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Locator, Page } from 'playwright-core';
import { toWorldMapCommand } from '../src/features/world/application/NoteAtlasMapper.js';
import { createWorldSnapshot } from '../src/features/world/application/snapshot/WorldSnapshot.js';
import { activateTemporarilyHidden } from './verify-temporary-ui.js';

/** Verify the atlas interaction and its self-contained export with fictional notes. */
export async function verifyMapAtlas(page: Page, directory: string): Promise<void> {
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  const open = panel.locator('[data-open-atlas]');
  const regionIndex = panel.locator('[data-region-index]');
  const dialog = panel.getByRole('dialog', { name: '世界志' });
  const contents = dialog.getByRole('combobox', { name: '目录' });
  const previous = dialog.getByRole('button', { name: '上一页' });
  const next = dialog.getByRole('button', { name: '下一页' });
  const clouds = dialog.getByRole('checkbox', { name: '页边淡云' });
  const image = dialog.getByRole('img');
  const preview = () => readAtlasMap(image);
  assert.equal(await open.isVisible(), false);
  assert.equal(await regionIndex.isVisible(), false);
  await activateTemporarilyHidden(regionIndex);
  await panel.getByRole('button', { name: 'Book 1', exact: true }).click();
  await stage.locator('.map-regional-town').first().waitFor();
  const position = () => stage.locator('.map-canvas > svg').getAttribute('viewBox');
  const originalPosition = await position();
  const writes = await page.evaluate(() => ({ ...Reflect.get(window, '__mapWrites') }));
  await activateTemporarilyHidden(open);
  assert.deepEqual(await contents.locator('option').allTextContents(), [
    '大陆总览',
    'Book 1',
    'Book 2',
  ]);
  assert.equal(await clouds.isChecked(), false);
  assert.equal(await previous.isDisabled(), true);
  assert.ok(await dialog.getByRole('heading', { name: '卷首记' }).isVisible());
  assert.ok(await dialog.locator('.map-atlas-spread section p').count());
  const history = dialog.locator('.world-history:not(.travel-notes)');
  await history.locator('summary').click();
  await history.locator('li').first().waitFor();
  assert.ok((await history.locator('li').count()) >= 1);
  await history.getByRole('button', { name: '暂停记录' }).click();
  await history.getByText(/已暂停/).waitFor();
  await history.getByRole('button', { name: '继续记录' }).click();
  await dialog.screenshot({ path: path.join(directory, 'world-history.png') });
  await history.locator('summary').click();
  const overview = await preview();
  assert.match(overview, /map-legend-sheet/);
  assert.match(overview, /map-settlement-city/);
  assert.match(overview, /map-field-furrows|map-river-ripples|map-shore-echo/);
  await dialog.screenshot({ path: path.join(directory, 'atlas-overview.png') });
  await clouds.check();
  assert.equal(await preview(), overview);
  assert.match(
    await dialog
      .getByRole('heading', { name: '大陆总览' })
      .evaluate((heading) => getComputedStyle(heading, '::after').backgroundImage),
    /data:image\/svg\+xml/,
  );
  await dialog.screenshot({ path: path.join(directory, 'atlas-overview-clouds.png') });

  await next.click();
  await dialog.getByRole('heading', { name: 'Book 1', exact: true }).waitFor();
  const region = await preview();
  assert.match(region, /map-regional-town/);
  assert.match(region, /map-settlement-town/);
  assert.doesNotMatch(region, /map-legend-sheet/);
  const viewBox = (svg: string) => /\bviewBox="([^"]+)"/.exec(svg)?.[1].split(' ').map(Number);
  assert.ok(viewBox(region)![2] < viewBox(overview)![2]);
  assert.ok(viewBox(region)![3] < viewBox(overview)![3]);
  assert.ok(await dialog.getByText('港口 1', { exact: true }).count());
  assert.match(await dialog.locator('[data-collected]').innerText(), /2 \/ 3 页/);
  await dialog.screenshot({ path: path.join(directory, 'atlas-region.png') });

  await previous.click();
  assert.equal(await preview(), overview);
  const downloaded = page.waitForEvent('download');
  await dialog.getByRole('button', { name: '导出离线地图册' }).click();
  const download = await downloaded;
  assert.equal(download.suggestedFilename(), 'note-world-atlas.html');
  const file = path.join(directory, download.suggestedFilename());
  await download.saveAs(file);

  const offline = await page.context().browser()!.newContext({ offline: true });
  try {
    const reader = await offline.newPage();
    const external: string[] = [];
    reader.on('request', (request) => {
      if (/^https?:/.test(request.url())) external.push(request.url());
    });
    await reader.goto(pathToFileURL(file).href);
    assert.deepEqual(await reader.locator('nav a').allTextContents(), ['大陆总览', 'Book 1']);
    assert.equal(await reader.locator('main').getAttribute('data-clouds'), '');
    assert.deepEqual(
      await reader.locator('img').evaluateAll(async (images) =>
        Promise.all(
          images.map(async (element) => {
            const image = element as HTMLImageElement;
            await image.decode();
            return decodeURIComponent(image.src.split(',')[1]);
          }),
        ),
      ),
      [overview, region],
    );
    await reader.getByRole('link', { name: 'Book 1', exact: true }).click();
    assert.match(reader.url(), /#atlas-page-2$/);
    assert.deepEqual(external, []);
  } finally {
    await offline.close();
  }

  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await panel.isVisible(), true);
  assert.equal(await stage.getAttribute('data-map-scope'), 'region');
  assert.equal(await position(), originalPosition);
  assert.deepEqual(await page.evaluate(() => ({ ...Reflect.get(window, '__mapWrites') })), writes);

  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await activateTemporarilyHidden(open);
  assert.equal(await clouds.isChecked(), false);
  assert.match(await dialog.locator('[data-collected]').innerText(), /1 \/ 3 页/);
  await image.evaluate((element: HTMLImageElement) => element.decode());
  assert.ok(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth));
  await dialog.screenshot({ path: path.join(directory, 'atlas-mobile.png') });
  await next.click();
  await dialog.getByRole('button', { name: '在地图上探索「Book 1」' }).click();
  assert.equal(await dialog.isVisible(), false);
  await panel.locator('.map-status').filter({ hasText: '正在查看「Book 1」' }).waitFor();
  await activateTemporarilyHidden(regionIndex);
  assert.equal(
    await panel.locator('.region-options button').first().getAttribute('aria-current'),
    'location',
  );
  await page.keyboard.press('Escape');
  await page.setViewportSize(viewport);
}

/** Reuse the seeded coastline fixture from the ocean artwork comparison. */
export async function verifyIslandAtlas(page: Page, directory: string): Promise<void> {
  const id = (value: number) => '20260101000000-' + value.toString(36).padStart(7, '0');
  const names = ['望潮湾', '白帆岛', '铜松岛', '长潮屿'];
  const tags = [['海岸', '港口'], ['港口'], ['森林'], ['山地']];
  const atlas = {
    notebooks: names.map((name, index) => ({ id: id(index + 1), name })),
    pages: names.flatMap((name, index) =>
      ['', '巡航簿', '守望塔', '石径'].map((suffix, place) => ({
        id: id(20 + index * 4 + place),
        notebookId: id(index + 1),
        title: name + suffix,
        characters: 1000 - place * 160,
        tags: tags[index],
        updated: '20260101000000',
      })),
    ),
    references: [],
  };
  const snapshot = createWorldSnapshot({
    ...toWorldMapCommand(atlas, { seed: 19 }),
    resolution: 0.3,
    title: '长潮群岛',
  });
  await page.evaluate(
    (value) => Reflect.get(window, '__gamifyMapDev').importSnapshot(value),
    snapshot,
  );
  const panel = page.locator('.map-panel');
  await panel.getByRole('status').filter({ hasText: '已载入快照' }).waitFor();
  const open = panel.locator('[data-open-atlas]');
  assert.equal(await open.isVisible(), false);
  await activateTemporarilyHidden(open);
  const dialog = panel.getByRole('dialog', { name: '世界志' });
  const image = dialog.getByRole('img');
  const islandMap = await readAtlasMap(image);
  assert.match(islandMap, /长潮群岛/);
  assert.deepEqual(await dialog.locator('select option').allTextContents(), ['大陆总览']);
  assert.equal(await dialog.getByRole('button', { name: '下一页' }).isDisabled(), true);
  assert.match(await dialog.locator('[data-collected]').innerText(), /已收录 1 页/);
  await dialog.screenshot({ path: path.join(directory, 'atlas-islands.png') });
  await dialog.getByRole('checkbox', { name: '页边淡云' }).check();
  assert.equal(await readAtlasMap(image), islandMap);
  await dialog.screenshot({ path: path.join(directory, 'atlas-islands-clouds.png') });
  await dialog.getByRole('button', { name: '返回地图' }).click();
}

function readAtlasMap(image: Locator): Promise<string> {
  return image.evaluate(async (element: HTMLImageElement) => {
    await element.decode();
    return (await fetch(element.src)).text();
  });
}

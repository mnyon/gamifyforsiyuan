/**
 * Verify map detail levels, note interaction and standalone SVG output.
 * Runs against the formal panel mounted by verify-map-open.ts.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from 'playwright-core';
import { activateTemporarilyHidden } from './verify-temporary-ui.js';

export async function verifyMapViewport(
  browser: Browser,
  page: Page,
  {
    previewDirectory,
    survey,
    writes,
  }: {
    previewDirectory: string;
    survey: { id: string; title: string };
    writes: Record<string, number>;
  },
): Promise<void> {
  const screenshot = path.join(previewDirectory, 'formal-map.png');
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  const townLabels = stage.locator('.map-label.map-label-town');
  const landmarks = stage.locator('.map-site');
  const trail = stage.locator('.map-road-trail').first();
  const hierarchy = stage.locator('.map-road-hierarchy').first();
  const detailSelector = '.map-field-furrows, .map-river-ripples, .map-shore-echo';
  const terrainDetails = stage.locator(detailSelector);
  const drawing = stage.locator('.map-canvas > svg');
  const geometry = () =>
    drawing
      .locator('.map-ridge, .map-road, .map-hit')
      .evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
  const initialGeometry = await geometry();
  const legend = panel.locator('.map-legend');
  const more = panel.locator('.map-actions');
  const moreSummary = more.locator('summary');
  const exportImage = panel.locator('[data-export-image]');
  const fullscreen = panel.locator('[data-fullscreen]');
  assert.equal(await exportImage.isVisible(), false);
  assert.equal(await more.isVisible(), false);
  assert.equal(await fullscreen.isVisible(), false);
  await activateTemporarilyHidden(moreSummary);
  assert.equal(await more.evaluate((element) => (element as HTMLDetailsElement).open), true);
  assert.equal(await exportImage.isVisible(), false);
  await page.keyboard.press('Escape');
  assert.equal(await more.evaluate((element) => (element as HTMLDetailsElement).open), false);
  assert.ok(await stage.isVisible());
  assert.ok((await landmarks.count()) > 0);
  assert.equal(await landmarks.first().isVisible(), false);
  assert.equal(await legend.locator('svg').isVisible(), false);
  await legend.locator('summary').click();
  const legendSvg = legend.locator('.map-legend-sheet');
  assert.ok(await legendSvg.isVisible());
  for (const kind of ['city', 'town']) {
    const shape = `.map-settlement-${kind} path`;
    const paths = (map: typeof stage) =>
      map
        .locator(`.map-settlement-${kind}`)
        .first()
        .locator('path')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('d')));
    assert.ok((await legendSvg.locator(shape).count()) > 0);
    assert.deepEqual(await paths(legendSvg), await paths(stage));
  }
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
  assert.ok((await terrainDetails.count()) > 0);
  assert.equal(await terrainDetails.first().isVisible(), false);
  assert.ok(await stage.locator('.map-label.map-label-city').first().isVisible());
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  const firstMapNote = stage.locator('.map-hit:focus');
  assert.equal(await firstMapNote.getAttribute('role'), 'button');
  assert.ok(await firstMapNote.getAttribute('aria-label'));
  const cityPageId = await firstMapNote.getAttribute('data-page-id');
  assert.ok(cityPageId);
  assert.equal(await firstMapNote.evaluate((marker) => marker.matches(':focus-visible')), true);
  const focusRings = await firstMapNote
    .locator('circle')
    .evaluateAll((circles) => circles.slice(0, 2).map((circle) => getComputedStyle(circle).stroke));
  assert.deepEqual(focusRings, ['rgb(63, 48, 34)', 'rgb(244, 236, 216)']);
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => Reflect.get(window, '__mapOpenedNotes')), [
    cityPageId,
  ]);
  await firstMapNote.blur();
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
  const surveyMarker = stage.locator(`.map-hit:not(.map-site)[data-page-id="${survey.id}"]`);
  assert.equal(await surveyMarker.getAttribute('aria-label'), survey.title);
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
  await stage.screenshot({ path: path.join(previewDirectory, 'formal-map-zoom.png') });
  await stage.locator('[data-zoom-out]').click();
  await stage.locator('[data-zoom-out]').click();
  assert.equal(await townLabels.first().isVisible(), false);

  await activateTemporarilyHidden(fullscreen);
  await townLabels.first().waitFor({ state: 'visible' });
  assert.equal(await stage.getAttribute('data-map-detail'), 'full');
  assert.ok(await hierarchy.isVisible());
  assert.deepEqual(await geometry(), initialGeometry);
  assert.deepEqual(await page.evaluate(() => Reflect.get(window, '__mapWrites')), writes);
  assert.ok(await legendSvg.isVisible());
  const stageBox = await stage.boundingBox();
  const legendBox = await legendSvg.boundingBox();
  assert.ok(stageBox && legendBox && legendBox.y >= stageBox.y + stageBox.height);
  await surveyMarker.locator('circle').first().hover();
  assert.equal(await panel.locator('.map-tooltip strong').textContent(), survey.title);
  const surveyLabel = stage.locator(`text.map-label[data-page-id="${survey.id}"]`);
  const surveyLines = surveyLabel.locator('tspan');
  assert.equal(
    await surveyLines.count(),
    2,
    'The mixed-title fixture wraps to two clickable lines',
  );
  for (const line of await surveyLines.all()) {
    const before = await page.evaluate(() => Reflect.get(window, '__mapOpenedNotes').length);
    await line.hover();
    assert.equal(await panel.locator('.map-tooltip strong').textContent(), survey.title);
    await line.click();
    await page.waitForFunction(
      ({ before, id }) => {
        const opened = Reflect.get(window, '__mapOpenedNotes');
        return opened.length === before + 1 && opened.at(-1) === id;
      },
      { before, id: survey.id },
    );
  }
  assert.equal(await stage.locator('text.map-label-area[data-page-id]').count(), 0);
  await page.mouse.move(0, 0);
  await panel.screenshot({ path: path.join(previewDirectory, 'formal-map-fullscreen.png') });

  const svgDownload = page.waitForEvent('download');
  await page.evaluate(() => Reflect.get(window, '__gamifyMapDev').exportSvg());
  const svgPath = await (await svgDownload).path();
  assert.ok(svgPath);
  const currentSvg = fs.readFileSync(svgPath, 'utf8');
  const sheet = /<svg[^>]+ width="(\d+)" height="(\d+)"[^>]* data-map-height="(\d+)"/.exec(
    currentSvg,
  );
  assert.ok(sheet && Number(sheet[2]) > Number(sheet[3]));
  assert.match(currentSvg, /map-legend-sheet/);

  const pngDownload = page.waitForEvent('download');
  await page.evaluate(() => Reflect.get(window, '__gamifyMapDev').exportPng());
  const png = await pngDownload;
  assert.equal(png.suggestedFilename(), 'note-world.png');
  const pngPath = await png.path();
  assert.ok(pngPath);
  const pngBytes = fs.readFileSync(pngPath);
  assert.equal(pngBytes.readUInt32BE(16), 2 * Number(sheet[1]));
  assert.equal(pngBytes.readUInt32BE(20), 2 * Number(sheet[2]), 'PNG includes the legend');

  await activateTemporarilyHidden(moreSummary);
  assert.equal(await more.evaluate((element) => (element as HTMLDetailsElement).open), true);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    activateTemporarilyHidden(exportImage),
  ]);
  assert.equal(await exportImage.isVisible(), false);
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
  const exportPath = path.join(previewDirectory, 'formal-map-export.svg');
  fs.writeFileSync(exportPath, exported);
  const exportPage = await browser.newPage({ viewport: { width: 1296, height: 1100 } });
  try {
    await exportPage.goto(pathToFileURL(exportPath).href);
    const exportMap = exportPage.locator('svg[data-map-height]');
    assert.ok(await exportMap.locator('.map-hit .map-settlement-city').first().isVisible());
    assert.ok(await exportMap.locator('.map-legend-sheet .map-settlement-city').isVisible());
    assert.ok(await exportMap.locator(detailSelector).first().isVisible());
    assert.ok(await exportMap.locator('text.map-label-city').first().isVisible());
    assert.ok(await exportMap.locator('text.map-label-town').first().isVisible());
    assert.equal(
      await exportMap
        .locator('text.map-label[data-page-id]')
        .first()
        .evaluate((label) => getComputedStyle(label).pointerEvents),
      'none',
    );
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
    await exportMap.screenshot({ path: path.join(previewDirectory, 'formal-map-export.png') });
  } finally {
    await exportPage.close();
  }
}

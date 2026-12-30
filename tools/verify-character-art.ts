// Browser verification for the code-drawn character renderer and its preview sheet.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startCharacterPreview } from './character-preview-server.js';

const preview = await startCharacterPreview();
const browser = await chromium.launch({
  channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
  headless: true,
});
const previewDirectory = path.resolve('dist/dev');
fs.mkdirSync(previewDirectory, { recursive: true });

try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(preview.url);
  await page.locator('#stage svg.pixel-character--portrait').waitFor();
  await page.locator('#character-select').selectOption('cafe-regular-v1');
  await page.locator('#stage svg[data-character="cafe-regular-v1"]').waitFor();

  const stage = page.locator('#stage svg.pixel-character');
  const layerSummary = async () =>
    stage.locator('.pixel-character__layer:not(.pixel-character__blink)').evaluateAll((groups) =>
      groups.map((group) => ({
        slot: group.getAttribute('data-slot') ?? '',
        part: group.getAttribute('data-part') ?? '',
        runs: group.querySelectorAll('rect').length,
      })),
    );
  const partOf = async (slot: string) =>
    stage
      .locator(`.pixel-character__layer[data-slot="${slot}"]:not(.pixel-character__blink)`)
      .getAttribute('data-part');

  assert.equal(await stage.getAttribute('data-character'), 'cafe-regular-v1');
  assert.equal(await stage.getAttribute('data-view'), 'portrait');
  assert.equal(await stage.getAttribute('data-expression'), 'quiet');
  assert.equal(await stage.getAttribute('viewBox'), '0 0 88 108');
  assert.equal(await stage.getAttribute('shape-rendering'), 'crispEdges');
  const quietLayers = await layerSummary();
  assert.deepEqual(
    quietLayers.map(({ slot }) => slot),
    [
      'chair',
      'hair-back',
      'legs',
      'skirt',
      'bodice',
      'book',
      'arms',
      'head',
      'hair-front',
      'brows',
      'eyes',
      'mouth',
      'hair-bow',
    ],
  );
  assert.ok((quietLayers[0]?.runs ?? 0) > 0);
  assert.equal(
    await stage.locator('.pixel-character__blink[data-slot="eyes"]').getAttribute('data-part'),
    'eyes-closed',
  );
  assert.equal((await stage.locator('.pixel-character__blink rect').count()) > 0, true);
  assert.equal(await page.locator('#gallery .gallery-card').count(), 4);
  assert.match(
    (await page.locator('#art-stats').textContent()) ?? '',
    /实际用色 26 种.*1 个眨眼层/,
  );
  assert.equal(await page.locator('#compare-current svg.pixel-character').count(), 1);
  await page.locator('#zoom-select').selectOption('5');
  assert.equal(await stage.evaluate((svg) => (svg as SVGElement).style.width), '440px');
  await page.locator('#zoom-select').selectOption('4');
  const references = (await page.evaluate(async () => {
    const response = await fetch('/api/references');
    return response.json();
  })) as string[];
  if (references.length) {
    await page.locator('#compare-reference').waitFor({ state: 'visible' });
    assert.match(
      (await page.locator('#compare-reference').getAttribute('src')) ?? '',
      /^\/references\//,
    );
    const selectedReference = await page.locator('#reference-select').inputValue();
    const alternative = references.find((reference) => reference !== selectedReference);
    if (alternative) {
      await page.locator('#reference-select').selectOption(alternative);
      assert.match(
        (await page.locator('#compare-reference').getAttribute('src')) ?? '',
        /^\/references\//,
      );
    }
  } else {
    assert.equal(await page.locator('#compare-empty').isVisible(), true);
  }

  // Switching expression replaces only brows, eyes and mouth; other layers keep identical runs.
  await page
    .locator('#expression-buttons')
    .getByRole('button', { name: 'smiling', exact: true })
    .click();
  await page.locator('#stage svg[data-expression="smiling"]').waitFor();
  const smilingLayers = await layerSummary();
  for (const [index, layer] of smilingLayers.entries()) {
    const base = quietLayers[index];
    assert.ok(base && layer.slot === base.slot);
    if (['brows', 'eyes', 'mouth'].includes(layer.slot))
      assert.equal(layer.part, `${layer.slot}-smiling`);
    else {
      assert.equal(layer.part, base.part);
      assert.equal(layer.runs, base.runs);
    }
  }
  assert.equal(await stage.locator('.pixel-character__blink').count(), 0);
  assert.equal(await partOf('eyes'), 'eyes-smiling');

  await page.getByRole('button', { name: '查看姿势 seated 表情 looking-room' }).click();
  await page.locator('#stage svg[data-expression="looking-room"]').waitFor();
  assert.equal(await partOf('eyes'), 'eyes-looking-room');
  assert.equal(await partOf('mouth'), 'mouth-looking-room');
  assert.equal(await stage.locator('.pixel-character__blink[data-part="eyes-closed"]').count(), 1);

  // Dedicated 32-pixel avatar and both actual-size scene placements render.
  const avatars = page.locator('#avatar-stage svg.pixel-character--avatar');
  assert.equal(await avatars.count(), 2);
  for (const avatar of await avatars.all()) {
    assert.equal(await avatar.getAttribute('viewBox'), '0 0 32 32');
    assert.deepEqual(
      await avatar
        .locator('.pixel-character__layer')
        .evaluateAll((groups) => groups.map((group) => group.getAttribute('data-slot'))),
      ['hair-back', 'outfit', 'face', 'eyes', 'mouth', 'hair-front', 'bow'],
    );
  }
  const actualSizes = page.locator('.actual-scene svg.pixel-character');
  assert.equal(await actualSizes.count(), 2);
  assert.deepEqual(
    await actualSizes.evaluateAll((svgs) => svgs.map((svg) => (svg as SVGElement).style.width)),
    ['190px', '92px'],
  );

  // Layer toggles hide only the chosen slot across portrait previews.
  const hairBackToggle = page
    .locator('.layer-item')
    .filter({ hasText: 'hair-back' })
    .locator('input');
  await hairBackToggle.uncheck();
  assert.equal(
    await page
      .locator('#stage .pixel-character__layer[data-slot="hair-back"]')
      .evaluate((group) => (group as SVGElement).style.display),
    'none',
  );
  assert.equal(
    await page
      .locator('#stage .pixel-character__layer[data-slot="head"]')
      .evaluate((group) => (group as SVGElement).style.display),
    '',
  );
  await hairBackToggle.check();

  // Palette swatches recolour live runs without touching the authored palette.
  await page
    .locator('#expression-buttons')
    .getByRole('button', { name: 'quiet', exact: true })
    .click();
  await page.locator('#stage svg[data-expression="quiet"]').waitFor();
  await page.getByLabel('调整头发颜色').evaluate((input: HTMLInputElement) => {
    input.value = '#123456';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal((await stage.locator('rect[fill="#123456"]').count()) > 0, true);
  assert.equal(await stage.locator('rect[fill="#e782a4"]').count(), 0);
  assert.match(await page.locator('#palette-json').inputValue(), /"hair": "#123456"/);
  await page.getByRole('button', { name: '还原源码配色' }).click();
  assert.equal(await stage.locator('rect[fill="#123456"]').count(), 0);
  assert.equal((await stage.locator('rect[fill="#e782a4"]').count()) > 0, true);
  assert.doesNotMatch(await page.locator('#palette-json').inputValue(), /#123456/);

  // Optics switches stop CSS animations for still inspection.
  await page.locator('#toggle-breath').uncheck();
  await page.locator('#toggle-blink').uncheck();
  assert.equal(
    await page.locator('#app').evaluate((app) => app.classList.contains('preview-no-breath')),
    true,
  );
  assert.equal(
    await stage
      .locator('.pixel-character__breath')
      .evaluate((group) => getComputedStyle(group).animationName),
    'none',
  );
  assert.equal(
    await stage
      .locator('.pixel-character__blink')
      .evaluate((group) => getComputedStyle(group).animationName),
    'none',
  );
  await page.locator('#toggle-breath').check();
  await page.locator('#toggle-blink').check();
  assert.equal(
    await stage
      .locator('.pixel-character__breath')
      .evaluate((group) => getComputedStyle(group).animationName),
    'pixel-character-breathe',
  );

  // The accepted v2 hi-bit portrait is the production default; legacy v1 stays
  // selectable in the preview for visual comparison only.
  await page.locator('#character-select').selectOption('cafe-regular');
  await page.locator('#stage svg[data-character="cafe-regular"]').waitFor();
  assert.equal(await stage.getAttribute('viewBox'), '0 0 192 208');
  assert.match((await page.locator('#art-stats').textContent()) ?? '', /实际用色 56 种/);
  assert.equal(await page.locator('#gallery .gallery-card').count(), 6);
  assert.equal(await partOf('face'), 'face-quiet');
  assert.equal(await stage.locator('.pixel-character__blink[data-slot="face"]').count(), 1);
  await page
    .locator('#expression-buttons')
    .getByRole('button', { name: 'smiling', exact: true })
    .click();
  await page.locator('#stage svg[data-expression="smiling"]').waitFor();
  assert.equal(await partOf('face'), 'face-smiling');
  assert.equal(await stage.locator('.pixel-character__blink').count(), 0);
  await page
    .locator('#expression-buttons')
    .getByRole('button', { name: 'quiet', exact: true })
    .click();
  await page.locator('#stage svg[data-expression="quiet"]').waitFor();
  assert.equal(
    await page.locator('#avatar-stage svg.pixel-character--avatar').first().getAttribute('viewBox'),
    '0 0 32 32',
  );
  assert.equal(
    await page.locator('#galgame-portrait svg[data-character="cafe-regular"]').count(),
    1,
  );
  assert.equal(await page.locator('.galgame-bg svg[data-background="cafe-night"]').count(), 1);
  assert.equal(await page.locator('.galgame-bg .story-ambience').count(), 1);
  await page
    .locator('#stage')
    .screenshot({ path: path.join(previewDirectory, 'character-v2-stage.png') });

  await page.screenshot({
    path: path.join(previewDirectory, 'character-preview.png'),
    fullPage: true,
  });
  await page
    .locator('#stage')
    .screenshot({ path: path.join(previewDirectory, 'character-stage.png') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [pose, expr] of [
    ['reading', 'looking-room'],
    ['turning', 'looking'],
    ['holding', 'smiling'],
    ['resting', 'looking-room'],
    ['writing', 'quiet'],
  ] as const) {
    await page.locator('#character-select').selectOption('cafe-' + pose);
    await page
      .locator('#expression-buttons')
      .getByRole('button', { name: expr, exact: true })
      .click();
    assert.equal(await stage.getAttribute('data-pose'), pose);
    assert.equal(
      await stage.locator('[data-slot=motion]').evaluate((n) => getComputedStyle(n).animationName),
      'none',
    );
    await stage.screenshot({ path: path.join(previewDirectory, pose + '.png') });
  }
  assert.deepEqual(errors, []);
  console.log('角色设定预览通过：部件分层、表情切换、调色板、动效开关与实际尺寸渲染均正常。');
} finally {
  await browser.close();
  await preview.close();
}

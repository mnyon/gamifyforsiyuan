import type { Page } from 'playwright-core';
import path from 'node:path';
import assert from 'node:assert/strict';
export async function verifyMapHeader(page: Page, root: string) {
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

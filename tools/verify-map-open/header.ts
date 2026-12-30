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
    const fullscreen = panel.locator('[data-fullscreen]');
    const more = header.locator('.map-actions');
    const regionIndex = panel.locator('[data-region-index]');
    const atlas = panel.locator('.map-reference-actions [data-open-atlas]');
    assert.equal(await fullscreen.isVisible(), false);
    assert.equal(await more.isVisible(), false);
    assert.equal(await regionIndex.isVisible(), false);
    assert.equal(await atlas.isVisible(), false);
    const guide = panel.locator('.map-first-guide');
    assert.equal(await guide.isVisible(), false);
    assert.equal(await guide.locator('span').textContent(), '点区域名进入，放大查看附近笔记。');
    const fits = await header.evaluate((row) => {
      const back = row.querySelector('[data-close]')!.getBoundingClientRect();
      const title = row.querySelector('h3')!.getBoundingClientRect();
      return (
        row.scrollWidth <= row.clientWidth &&
        back.right <= title.left &&
        title.right <= row.getBoundingClientRect().right &&
        row.querySelector('h3')!.scrollWidth <= title.width &&
        back.width >= 44 &&
        back.height >= 44
      );
    });
    assert.ok(fits, 'One-line map header and touch targets fit at 320px');
    const reference = panel.locator('.map-reference-actions');
    const legend = reference.locator('summary');
    assert.ok(await legend.isVisible());
    for (const target of [legend, ...(await panel.locator('.map-zoom button').all())]) {
      const box = await target.boundingBox();
      assert.ok(
        box && box.width + 0.5 >= 44 && box.height + 0.5 >= 44,
        'Map touch target is at least 44px',
      );
    }
    await legend.click();
    assert.ok(await reference.locator('.map-legend-content svg').isVisible());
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

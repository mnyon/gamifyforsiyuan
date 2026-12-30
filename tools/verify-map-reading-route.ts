import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { activateTemporarilyHidden } from './verify-temporary-ui.js';

interface RouteFixture {
  world: readonly string[];
  regional: readonly string[];
  regionId: string;
  previewDirectory: string;
}

/** Check route order, note opening, viewport changes and isolation from the map cache. */
export async function verifyMapReadingRoute(page: Page, fixture: RouteFixture): Promise<void> {
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  const selector = panel.getByRole('combobox', { name: '路线起点' });
  const stops = stage.locator('.map-reading-route-stop');
  const list = panel.getByRole('list', { name: '沿途站点' });
  const routeButton = panel.locator('[data-reading-route]');
  const exitButton = panel.getByRole('button', { name: '退出路线', exact: true });
  const region = panel.locator('[data-region-index]');
  const fullscreen = panel.locator('[data-fullscreen]');
  const viewBox = () => stage.locator('.map-canvas > svg').getAttribute('viewBox');
  const original = await viewBox();
  const writes = await page.evaluate(() => ({ ...Reflect.get(window, '__mapWrites') }));
  const expectRoute = async (ids: readonly string[]) => {
    await list.getByText('终点', { exact: true }).waitFor();
    assert.deepEqual(
      await stops.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-page-id'))),
      ids,
    );
    assert.deepEqual(await stops.locator('text').allTextContents(), ['1', '2', '3', '4']);
    assert.equal(await stage.locator('.map-reading-route-link').count(), ids.length - 1);
    assert.equal(await list.getByRole('button').count(), ids.length);
    assert.equal(await list.getByText('下一站', { exact: true }).count(), 1);
    assert.deepEqual(
      await stops.evaluateAll((nodes) =>
        nodes.every((node) => {
          const circle = node.querySelector('.map-reading-route-anchor');
          const original = Array.from(
            node
              .closest('svg')!
              .querySelectorAll('.map-hit:not(.map-reading-route-stop,.map-site)'),
          ).find((hit) => hit.getAttribute('data-page-id') === node.getAttribute('data-page-id'));
          const anchor = original?.querySelector('circle');
          return (
            anchor &&
            Number(circle?.getAttribute('cx')) === Number(anchor.getAttribute('cx')) &&
            Number(circle?.getAttribute('cy')) === Number(anchor.getAttribute('cy'))
          );
        }),
      ),
      true,
    );
  };
  const expectOpen = async (expected: string, action: () => Promise<void>) => {
    const count = await page.evaluate(() => Reflect.get(window, '__mapOpenedNotes').length);
    await action();
    await page.waitForFunction(
      ({ count, expected }) => {
        const opened = Reflect.get(window, '__mapOpenedNotes');
        return opened.length === count + 1 && opened.at(-1) === expected;
      },
      { count, expected },
    );
  };

  assert.equal(await panel.locator('.map-actions').isVisible(), false);
  assert.equal(await routeButton.isVisible(), false);
  assert.equal(await region.isVisible(), false);
  assert.equal(await fullscreen.isVisible(), false);
  await activateTemporarilyHidden(routeButton);
  await selector.selectOption(fixture.world.at(-1)!);
  await panel.getByText('这篇笔记没有指向当前地图其他聚落的引用。', { exact: true }).waitFor();
  assert.equal(await stops.count(), 0);
  await selector.selectOption(fixture.world[0]);
  await expectRoute(fixture.world);
  await panel.screenshot({
    path: path.join(fixture.previewDirectory, 'reading-route-sidebar.png'),
  });
  await expectOpen(fixture.world[1], () => list.getByRole('button').nth(1).click());
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expectOpen(fixture.world[1], () => page.keyboard.press('Enter'));
  await exitButton.click();
  assert.equal(await stops.count(), 0);
  assert.equal(await viewBox(), original);

  await activateTemporarilyHidden(region);
  await panel.locator(`[data-region-id="${fixture.regionId}"]`).click();
  await stage.locator('.map-regional-town').first().waitFor();
  await activateTemporarilyHidden(routeButton);
  assert.ok(
    !(
      await selector
        .locator('option')
        .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))
    ).includes(fixture.world[1]),
  );
  await selector.selectOption(fixture.regional[0]);
  await expectRoute(fixture.regional);
  const badges = await stops.locator('.map-reading-route-badge').evaluateAll((nodes) =>
    nodes.map((node) => ({
      x: Number(node.getAttribute('cx')),
      y: Number(node.getAttribute('cy')),
      r: Number(node.getAttribute('r')),
    })),
  );
  assert.ok(
    badges.every((badge, index) =>
      badges
        .slice(0, index)
        .every((other) => Math.hypot(other.x - badge.x, other.y - badge.y) >= badge.r + other.r),
    ),
  );
  await activateTemporarilyHidden(fullscreen);
  await panel.screenshot({
    path: path.join(fixture.previewDirectory, 'reading-route-fullscreen.png'),
  });
  await expectOpen(fixture.regional[2], () =>
    stops.nth(2).locator('.map-reading-route-badge').click(),
  );
  assert.equal(await panel.evaluate((element) => element.classList.contains('immersive')), false);
  await panel.getByRole('button', { name: '返回大陆总览', exact: true }).click();
  assert.equal(await stops.count(), 0);
  assert.equal(await selector.isVisible(), false);
  assert.deepEqual(await page.evaluate(() => ({ ...Reflect.get(window, '__mapWrites') })), writes);
}

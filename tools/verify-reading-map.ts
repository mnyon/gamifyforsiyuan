import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page } from 'playwright-core';
import type { MapPresence } from '../src/features/story/domain/ReadingPresence.js';
import type { ReadingCharacterId } from '../src/features/story/domain/ReadingTypes.js';

interface ReadingMapWindow {
  __setReadingMapMode(enabled: boolean): void;
  __failReadingConsumption(enabled: boolean): void;
  __setReadingMapPresences(value: Partial<Record<string, MapPresence>>): void;
  __setCafePages(value: Record<string, { title: string; text: string }>): void;
  __setCafeMapReason(enabled: boolean): void;
  __remountMapView(workspace?: string): void;
  __mapOpenedNotes: string[];
}

export async function verifyReadingMap(page: Page, previewDirectory: string): Promise<void> {
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  await page.locator('.map-toggle').click();
  await stage.locator('.map-canvas > svg').waitFor({ state: 'visible' });
  const visiblePages = (await stage
    .locator('.map-hit[data-page-id]:not(.map-site)')
    .evaluateAll((nodes) => [
      ...new Set(nodes.map((node) => node.getAttribute('data-page-id')).filter(Boolean)),
    ])) as string[];
  assert.ok(visiblePages.length >= 3, 'The fictional map exposes at least three settlements');
  await panel.locator('[data-close]').click();

  const characterIds: ReadingCharacterId[] = ['cafe-regular', 'map-visitor', 'trail-partner'];
  const presences = Object.fromEntries(
    characterIds.map((characterId, index) => [
      characterId,
      {
        characterId,
        item: {
          id: 'map-reading-' + index,
          characterId,
          pageId: visiblePages[index],
          reason: index === 0 ? 'emotional' : index === 1 ? 'sparse' : 'long-note',
          score: 0.8,
        },
        selectedAt: 1,
      } satisfies MapPresence,
    ]),
  );
  await page.evaluate(
    ({ value }) => {
      const host = window as unknown as ReadingMapWindow;
      host.__setReadingMapPresences(value);
      host.__setReadingMapMode(true);
      host.__remountMapView('verify-reading-map');
    },
    { value: presences },
  );
  await page.locator('.map-toggle').click();
  await stage.locator('.map-canvas > svg').waitFor({ state: 'visible' });
  await page.waitForFunction(() => {
    const root = document.querySelector('#gamify-for-siyuan-view')?.shadowRoot;
    return root?.querySelectorAll('.map-reading-avatar').length === 3;
  });
  assert.equal(await stage.locator('.map-reading-avatar').count(), 3);
  await panel.screenshot({ path: path.join(previewDirectory, 'story-map-reading-markers.png') });
  const fullscreen = panel.locator('[data-fullscreen]');
  await fullscreen.click();
  await panel.locator('.map-legend summary').click();
  await fullscreen.blur();
  await page.mouse.move(0, 0);
  await panel.screenshot({
    path: path.join(previewDirectory, 'story-map-reading-fullscreen.png'),
    animations: 'disabled',
    style: '.map-stage:focus-visible { box-shadow: none; }',
  });
  await fullscreen.click();

  const marker = page.getByRole('button', { name: /查看少女/ });
  await marker.click();
  const card = page.locator('.map-reading-card');
  await card.getByText(/反倒最想看看开头/).waitFor();
  assert.equal(await marker.getAttribute('aria-expanded'), 'true');
  assert.equal(
    await card.evaluate((element) => getComputedStyle(element).color),
    'rgb(63, 48, 34)',
  );
  assert.equal(await card.locator('.story-task-progress').count(), 0);
  assert.equal(await card.locator('.story-agreement').count(), 0);
  assert.equal(await card.getByRole('button', { name: '去读这一页' }).count(), 1);
  await card.screenshot({ path: path.join(previewDirectory, 'story-map-reading.png') });

  await card.getByRole('button', { name: '去读这一页' }).click();
  await page.waitForFunction(
    (pageId) => (window as unknown as ReadingMapWindow).__mapOpenedNotes.at(-1) === pageId,
    visiblePages[0],
  );
  await page.waitForFunction(() => {
    const root = document.querySelector('#gamify-for-siyuan-view')?.shadowRoot;
    return root?.querySelectorAll('.map-reading-avatar').length === 2;
  });
  assert.equal(await stage.locator('.map-reading-avatar').count(), 2);
  await panel.getByText('已记下这次阅读邀约。').waitFor();

  await page.evaluate(() => (window as unknown as ReadingMapWindow).__failReadingConsumption(true));
  const partner = page.getByRole('button', { name: /查看旅伴/ });
  await partner.click();
  await card.getByRole('button', { name: '去读这一页' }).click();
  await card.getByText('已打开笔记。这次邀约暂时没能记下来。').waitFor();
  assert.equal(await stage.locator('.map-reading-avatar').count(), 2);
  assert.equal(await partner.getAttribute('aria-expanded'), 'true');

  await page.evaluate((pageId) => {
    const host = window as unknown as ReadingMapWindow;
    host.__failReadingConsumption(false);
    host.__setCafePages({
      [pageId]: { title: '港口 1', text: '窗外下雨的时候，路灯被拉得很长。' },
    });
    host.__setCafeMapReason(true);
    host.__setReadingMapMode(true);
    host.__setReadingMapPresences({
      'cafe-regular': {
        characterId: 'cafe-regular',
        item: {
          id: 'map-reading-reason',
          characterId: 'cafe-regular',
          pageId,
          reason: 'emotional',
          score: 0.8,
        },
        selectedAt: 2,
      },
    });
    host.__remountMapView('verify-reading-map-reason');
  }, visiblePages[0]);
  await page.locator('.map-toggle').click();
  await stage.locator('.map-canvas > svg').waitFor({ state: 'visible' });
  await page.waitForFunction(() => {
    const root = document.querySelector('#gamify-for-siyuan-view')?.shadowRoot;
    return root?.querySelectorAll('.map-reading-avatar').length === 1;
  });
  const reasonMarker = page.getByRole('button', { name: /查看少女/ });
  await reasonMarker.click();
  await card.getByText(/我在这页停了一会儿，因为「港口 1」让我想起了雨。/).waitFor();
  await page.evaluate(() => {
    const host = window as unknown as ReadingMapWindow;
    host.__setCafeMapReason(false);
    host.__setCafePages({});
    host.__setReadingMapMode(false);
    host.__setReadingMapPresences({});
  });
  await panel.locator('[data-close]').click();
}

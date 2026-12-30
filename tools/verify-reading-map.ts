import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page } from 'playwright-core';
import type { ReadingPresenceState } from '../src/features/story/domain/ReadingPresence.js';

interface ReadingMapWindow {
  __allowMapNoteOpening(allowed: boolean): void;
  __failReadingConsumption(enabled: boolean): void;
  __setReadingMapPresences(value: ReadingPresenceState['map']): void;
  __setCafePages(value: Record<string, { title: string; text: string }>): void;
  __setCafeMapReason(enabled: boolean): void;
  __remountMapView(workspace?: string): void;
  __mapOpenedNotes: string[];
  __gamifyMapDev: { toggleFullscreen(): void };
}

export async function verifyReadingMap(page: Page, previewDirectory: string): Promise<void> {
  const panel = page.locator('.map-panel');
  const stage = panel.locator('.map-stage');
  await page.locator('.map-toggle').click();
  await stage.locator('.map-canvas > svg').waitFor({ state: 'visible' });
  const pageId = await stage
    .locator('.map-hit[data-page-id]:not(.map-site)')
    .first()
    .getAttribute('data-page-id');
  assert.ok(pageId, 'The fictional map exposes a settlement for the invitation');
  await panel.locator('[data-close]').click();

  await page.evaluate((pageId) => {
    const host = window as unknown as ReadingMapWindow;
    host.__setReadingMapPresences({
      'cafe-regular': {
        characterId: 'cafe-regular',
        item: {
          id: 'map-reading-invitation',
          characterId: 'cafe-regular',
          pageId,
          reason: 'emotional',
          score: 0.8,
        },
        selectedAt: 1,
      },
    });
    host.__remountMapView('verify-reading-map');
  }, pageId);
  await page.locator('.map-toggle').click();
  await stage.locator('.map-canvas > svg').waitFor({ state: 'visible' });
  const marker = stage.getByRole('button', { name: /查看少女/ });
  await marker.waitFor();
  assert.equal(await stage.locator('.map-reading-avatar').count(), 1);
  await panel.screenshot({ path: path.join(previewDirectory, 'story-map-reading-markers.png') });
  const fullscreen = panel.locator('[data-fullscreen]');
  assert.equal(await fullscreen.isVisible(), false);
  await page.evaluate(() =>
    (window as unknown as ReadingMapWindow).__gamifyMapDev.toggleFullscreen(),
  );
  await panel.locator('.map-legend summary').click();
  await fullscreen.blur();
  await page.mouse.move(0, 0);
  await panel.screenshot({
    path: path.join(previewDirectory, 'story-map-reading-fullscreen.png'),
    animations: 'disabled',
    style: '.map-stage:focus-visible { box-shadow: none; }',
  });
  await page.evaluate(() =>
    (window as unknown as ReadingMapWindow).__gamifyMapDev.toggleFullscreen(),
  );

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

  const readPage = card.getByRole('button', { name: '去读这一页' });
  const openedNotes = () =>
    page.evaluate(() => (window as unknown as ReadingMapWindow).__mapOpenedNotes);
  const beforeOpen = (await openedNotes()).length;
  await page.evaluate(() => (window as unknown as ReadingMapWindow).__allowMapNoteOpening(false));
  await readPage.click();
  await card.getByText('这一页暂时打不开了。').waitFor();
  assert.equal((await openedNotes()).length, beforeOpen);
  assert.equal(await marker.getAttribute('aria-expanded'), 'true');

  await page.evaluate(() => {
    const host = window as unknown as ReadingMapWindow;
    host.__allowMapNoteOpening(true);
    host.__failReadingConsumption(true);
  });
  await readPage.click();
  await card.getByText('已打开笔记。这次邀约暂时没能记下来。').waitFor();
  assert.deepEqual((await openedNotes()).slice(beforeOpen), [pageId]);
  assert.equal(await stage.locator('.map-reading-avatar').count(), 1);
  assert.equal(await marker.getAttribute('aria-expanded'), 'true');

  await page.evaluate(() =>
    (window as unknown as ReadingMapWindow).__failReadingConsumption(false),
  );
  await readPage.click();
  await marker.waitFor({ state: 'detached' });
  assert.equal(await stage.locator('.map-reading-avatar').count(), 0);
  assert.deepEqual((await openedNotes()).slice(beforeOpen), [pageId, pageId]);
  await panel.getByText('已记下这次阅读邀约。').waitFor();

  await page.evaluate((pageId) => {
    const host = window as unknown as ReadingMapWindow;
    host.__setCafePages({
      [pageId]: { title: '港口 1', text: '窗外下雨的时候，路灯被拉得很长。' },
    });
    host.__setCafeMapReason(true);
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
  }, pageId);
  await page.locator('.map-toggle').click();
  await stage.locator('.map-canvas > svg').waitFor({ state: 'visible' });
  await marker.click();
  await card.getByText(/我在这页停了一会儿，因为「港口 1」让我想起了雨。/).waitFor();
  await page.evaluate(() => {
    const host = window as unknown as ReadingMapWindow;
    host.__setCafeMapReason(false);
    host.__setCafePages({});
    host.__setReadingMapPresences({});
  });
  await panel.locator('[data-close]').click();
}

export async function verifyGuidedRoute(page: Page, previewDirectory: string, origin: string) {
  const panel = page.locator('.map-panel');
  await page.evaluate((id) => {
    const host = window as unknown as ReadingMapWindow;
    host.__setReadingMapPresences({
      'cafe-regular': {
        characterId: 'cafe-regular',
        item: {
          id: 'guide',
          characterId: 'cafe-regular',
          pageId: id,
          reason: 'emotional',
          score: 0.8,
        },
        selectedAt: 3,
      },
    });
  }, origin);
  await panel.locator('[data-close]').click();
  await page.locator('.map-toggle').click();
  const marker = panel.getByRole('button', { name: /查看少女/ });
  const card = panel.locator('.map-reading-card');
  const openedNotes = () =>
    page.evaluate(() => (window as unknown as ReadingMapWindow).__mapOpenedNotes);
  await marker.click();
  const guided = card.getByRole('button', { name: '沿着她的书签走' });
  const beforeRoute = (await openedNotes()).length;
  await guided.click();
  await panel.getByText(/她把书签放在第一站/).waitFor();
  assert.equal((await openedNotes()).length, beforeRoute);
  await panel.screenshot({ path: path.join(previewDirectory, 'guided-reading.png') });
  await panel.getByRole('button', { name: '退出路线' }).click();
  await marker.click();
  await guided.click();
  const first = panel.locator('.map-reading-route-result ol button').first();
  await first.click();
  await panel.getByText('已记下这次阅读邀约。').waitFor();
  assert.equal((await openedNotes()).at(-1), origin);
  await panel.getByRole('button', { name: '退出路线' }).click();

  await page.evaluate(() => (window as unknown as ReadingMapWindow).__setReadingMapPresences({}));
}

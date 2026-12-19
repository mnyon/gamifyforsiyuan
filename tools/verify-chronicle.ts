// Browser verification for the map chronicle. Uses only fictional notes and a
// snapshot import, so it never calls SiYuan or Habitica.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { toWorldMapCommand } from '../src/features/world/application/NoteAtlasMapper.js';
import { createWorldSnapshot } from '../src/features/world/application/snapshot/WorldSnapshot.js';
import type { NoteAtlas } from '../src/features/world/domain/NoteAtlas.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(
  process.env.GAMIFY_RENDER_NODE_MODULES
    ? path.join(process.env.GAMIFY_RENDER_NODE_MODULES, '_chronicle.cjs')
    : import.meta.url,
);
const { chromium } = require('playwright-core') as typeof import('playwright-core');
const code = fs.readFileSync(path.join(root, 'dist/dev/preview.js'), 'utf8');

const id = (n: number) => '20260101000000-' + n.toString(36).padStart(7, '0');

function atlas(): NoteAtlas {
  const notebooks = [
    { id: id(1), name: '北境' },
    { id: id(2), name: '苍林' },
    { id: id(3), name: '潮湾' },
  ];
  const tags = ['mountain', 'forest', 'library', 'farm', 'port'];
  const pages = Array.from({ length: 90 }, (_, index) => ({
    id: id(100 + index),
    notebookId: notebooks[index % notebooks.length].id,
    title: ['Harbor', 'Library', 'Farm', 'Watch'][index % 4] + ' ' + (index + 1),
    characters: 120 + index * 7,
    bodyBlocks: 2 + (index % 8),
    tags: [tags[index % tags.length]],
    updated: '20260' + ((index % 9) + 1) + '01000000',
  }));
  const references = pages.slice(1).map((page, index) => ({
    sourceId: pages[index].id,
    targetId: page.id,
    count: (index % 3) + 1,
  }));
  return {
    notebooks,
    pages,
    references,
    referenceCount: references.length,
  };
}

const command = {
  ...toWorldMapCommand(atlas(), {
    width: 320,
    height: 200,
    seed: 499705571,
  }),
  resolution: 0.25,
  title: '笔记世界',
};
const snapshot = createWorldSnapshot(command, new Date('2026-12-06T00:00:00.000Z'));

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
  page.on('console', (message) => {
    if (message.type() === 'error') console.log('[browser]', message.text());
  });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().isNavigationRequest()) {
      return route.fulfill({
        body: '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body></body></html>',
        contentType: 'text/html; charset=utf-8',
      });
    }
    if (url.pathname.startsWith('/plugins/gamify-for-siyuan/assets/')) {
      return route.fulfill({ body: '', contentType: 'image/png' });
    }
    return route.abort();
  });
  await page.addInitScript('globalThis.__name = value => value;');
  await page.goto('http://localhost:9876/');
  await page.evaluate(
    ({ code, snapshot }) => {
      const lib = new Function('require', 'module', code + ';return GamifyPreview;')(
        () => ({ Plugin: class {} }),
        { exports: {} },
      ) as typeof import('../tests/fixtures/plugin-simulation/preview.js');
      const state = lib.newProgress();
      const view = new lib.GamifyView({
        css: lib.PLUGIN_CSS,
        coinSkinPreferences: new lib.CoinSkinPreferences('gamify-for-siyuan', 'verify'),
        onConnect: async () => {},
        onSound: () => {},
        onAdventureLoad: async () => {},
        onAdventureAction: async () => undefined,
      });
      view.update({ state });
      view.open();
      (
        window as unknown as {
          __gamifyMapDev?: { importSnapshot(value: unknown): void };
        }
      ).__gamifyMapDev?.importSnapshot(snapshot);
      (window as unknown as { __chronicleView: typeof view }).__chronicleView = view;
    },
    { code, snapshot },
  );
  try {
    await page.waitForFunction(
      () => {
        const details = document
          .querySelector('#gamify-for-siyuan-view')
          ?.shadowRoot?.querySelector<HTMLDetailsElement>('.map-chronicle');
        return !!details && !details.hidden;
      },
      undefined,
      { timeout: 10_000 },
    );
  } catch (error) {
    console.log(
      await page.evaluate(() => {
        const root = document.querySelector('#gamify-for-siyuan-view')?.shadowRoot;
        const view = (
          window as unknown as {
            __chronicleView?: {
              mapPanel?: {
                busy?: boolean;
                lastSvg?: string;
                snapshot?: unknown;
              };
            };
          }
        ).__chronicleView;
        return {
          dev: Object.keys(
            (
              window as unknown as {
                __gamifyMapDev?: Record<string, unknown>;
              }
            ).__gamifyMapDev ?? {},
          ),
          busy: view?.mapPanel?.busy,
          hasSvg: Boolean(view?.mapPanel?.lastSvg),
          hasSnapshot: Boolean(view?.mapPanel?.snapshot),
          status: root?.querySelector<HTMLElement>('.map-status')?.textContent,
          chronicleHidden: root?.querySelector<HTMLDetailsElement>('.map-chronicle')?.hidden,
        };
      }),
    );
    throw error;
  }
  await page.evaluate(async () => {
    const view = (
      window as unknown as {
        __chronicleView: {
          mapPanel: { open(): Promise<void> };
        };
      }
    ).__chronicleView;
    await view.mapPanel.open();
  });
  const result = await page.evaluate(() => {
    const root = document.querySelector('#gamify-for-siyuan-view')?.shadowRoot;
    const details = root?.querySelector<HTMLDetailsElement>('.map-chronicle');
    const summary = root?.querySelector<HTMLElement>('.map-chronicle-summary')?.textContent ?? '';
    const paragraphs = [
      ...(root?.querySelectorAll<HTMLElement>('.map-chronicle-body p') ?? []),
    ].map((item) => item.textContent ?? '');
    const svg = root?.querySelector<SVGSVGElement>('.map-canvas > svg')?.outerHTML ?? '';
    return {
      hidden: details?.hidden ?? true,
      open: details?.open ?? false,
      summary,
      paragraphs,
      svgContainsSummary: Boolean(summary && svg.includes(summary)),
    };
  });
  assert.equal(result.hidden, false);
  assert.equal(result.open, false);
  assert.ok(result.summary.length > 0);
  assert.ok(result.paragraphs.length >= 2 && result.paragraphs.length <= 3);
  assert.equal(result.svgContainsSummary, false);
  await page.evaluate(() => {
    const details = document
      .querySelector('#gamify-for-siyuan-view')
      ?.shadowRoot?.querySelector<HTMLDetailsElement>('.map-chronicle');
    if (details) details.open = true;
  });
  assert.equal(
    await page.evaluate(
      () =>
        document
          .querySelector('#gamify-for-siyuan-view')
          ?.shadowRoot?.querySelector<HTMLDetailsElement>('.map-chronicle')?.open,
    ),
    true,
  );
  assert.deepEqual(errors, []);
  console.log('Chronicle UI passed');
  console.log(result.summary);
  console.log(result.paragraphs.join('\n'));
  await context.close();
} finally {
  await browser.close();
}

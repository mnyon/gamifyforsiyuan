/**
 * Exercise the real idle scheduler with a fictional large library, never an actual workspace.
 * Report observed slice times and interleaving with keystrokes rather than gating on machine speed.
 * Keep the browser and network isolated from the normal user profile.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<textarea aria-label="editor"></textarea>' }),
  );
  await page.goto('http://fictional.invalid/');
  await page.addScriptTag({
    content: 'globalThis.__name=x=>x;' + fs.readFileSync('dist/dev/preview.js', 'utf8'),
  });
  await page.getByLabel('editor').focus();
  await page.evaluate(() => {
    const lib = Reflect.get(
      window,
      'GamifyPreview',
    ) as typeof import('../tests/fixtures/plugin-simulation/preview.js');
    const pages = Array.from({ length: 50000 }, (_, i) => ({
      id: 'private-' + i,
      title: 'secret ' + i,
      notebookId: 'book',
      created: '20240101010101',
      characters: i,
    }));
    const atlas = { pages, notebooks: [{ id: 'book', name: 'fictional' }], references: [] };
    const measured = { slices: 0, worst: 0, interleaved: 0, done: false, count: 0 };
    Reflect.set(window, 'measurement', measured);
    const idle = requestIdleCallback.bind(window);
    window.requestIdleCallback = (cb, options) =>
      idle((deadline) => {
        const start = performance.now();
        cb(deadline);
        measured.worst = Math.max(measured.worst, performance.now() - start);
        measured.slices++;
      }, options);
    const history = new lib.LocalWorldHistory('large');
    history.subscribe(() => {
      if (history.message === '') {
        measured.count = history.read().entries[0]?.pages;
        measured.done = true;
      }
    });
    document.querySelector('textarea')!.addEventListener('input', () => {
      if (!measured.done) measured.interleaved++;
    });
    history.index(atlas);
  });
  const sentence = 'the quick brown fox jumps over a very quiet library';
  await page.keyboard.type(sentence, { delay: 5 });
  await page.waitForFunction(() => Reflect.get(window, 'measurement').done);
  const result = await page.evaluate(() => ({
    ...Reflect.get(window, 'measurement'),
    leaked: /private|secret|fictional/.test(JSON.stringify(localStorage)),
  }));
  assert.equal(result.count, 50000);
  assert.equal(result.leaked, false);
  assert.ok(result.slices >= 130);
  assert.ok(result.interleaved > 0);
  assert.equal(await page.locator('textarea').inputValue(), sentence);
  console.log('50k metadata rows, fictional editor', JSON.stringify(result));
} finally {
  await browser.close();
}

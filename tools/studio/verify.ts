import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { parsePack } from '../../src/features/story/domain/StoryPack.js';

const browser = await chromium.launch({
  channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
  headless: true,
});
try {
  fs.mkdirSync('dist/dev', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1210, height: 810 }, offline: true });
  assert.equal(
    parsePack(JSON.parse(fs.readFileSync('dist/after-rain.json', 'utf8'))).beats.length,
    6,
  );
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push('unexpected network request');
  });
  await page.goto(pathToFileURL(path.resolve('dist/echo-studio.html')).href);
  await page.locator('#title').fill('靠窗的一叠信');
  await page.locator('#words').fill('还没写完的私稿');
  await page.reload();
  assert.equal(await page.locator('#words').inputValue(), '还没写完的私稿');
  await page.locator('#add').click();
  await page.locator('#words').fill('桥的另一头也在下雨吗？我想把这边的伞送过去。');
  await page.locator('summary').click();
  await page.locator('#include').check();
  await page.locator('#publish').click();
  assert.match(await page.locator('#status').innerText(), /动作/);
  await page.locator('#action').fill('她轻轻抖开一把画在纸上的伞。');
  await page.locator('#theme').selectOption('threads');
  assert.match(await page.locator('#line').innerText(), /另一头/);
  await page.screenshot({ path: 'dist/dev/studio.png', fullPage: true });
  const download = page.waitForEvent('download');
  await page.locator('#publish').click();
  const exported = await download;
  const file = await exported.path();
  assert.ok(file);
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(!raw.includes('私稿'));
  assert.equal(parsePack(JSON.parse(raw)).beats.length, 1);
  await page.locator('#duplicate').click();
  assert.equal(await page.locator('#include').isChecked(), false);
  await page.locator('#file').setInputFiles({
    name: 'future.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":2}'),
  });
  await page.getByText(/导入失败/).waitFor();
  assert.equal(await page.locator('#list button').count(), 3);
  page.once('dialog', (dialog) => dialog.accept());
  await page.locator('#file').setInputFiles({
    name: 'example.json',
    mimeType: 'application/json',
    buffer: Buffer.from(raw),
  });
  await page.waitForFunction(() => document.querySelectorAll('#list button').length === 1);
  const draftDownload = page.waitForEvent('download');
  await page.locator('#backup').click();
  const draftFile = await (await draftDownload).path();
  assert.ok(draftFile);
  const archive = fs.readFileSync(draftFile);
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(
    (raw) => localStorage.setItem('vast-soul:creative-notebook:v1', raw),
    archive.toString(),
  );
  await page.reload();
  await page.getByRole('button', { name: '导出升级前草稿' }).waitFor();
  assert.equal(
    await page.evaluate(() => localStorage.getItem('vast-soul:creative-notebook:v1:original')),
    archive.toString(),
  );
  assert.equal(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('vast-soul:creative-notebook:v1')!).version,
    ),
    2,
  );
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  assert.equal(await page.locator('#words').inputValue(), '');
  await page
    .locator('#file')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: archive });
  await page.waitForFunction(() => !!document.querySelector<HTMLTextAreaElement>('#words')?.value);
  await page.reload();
  assert.match(await page.locator('#words').inputValue(), /另一头/);
  await page.evaluate(() =>
    localStorage.setItem('vast-soul:creative-notebook:v1', '{"version":42}'),
  );
  await page.reload();
  await page.locator('#words').fill('试写一行');
  assert.equal(
    await page.evaluate(() => localStorage.getItem('vast-soul:creative-notebook:v1')),
    '{"version":42}',
  );
  await page.getByRole('button', { name: '导出原始数据' }).waitFor();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page
    .locator('#file')
    .setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: archive });
  await page.waitForFunction(() => !!document.querySelector<HTMLTextAreaElement>('#words')?.value);
  await page.setViewportSize({ width: 320, height: 720 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'dist/dev/studio-mobile.png', fullPage: true });
  assert.deepEqual(errors, []);
  console.log('Offline writer, draft recovery, export isolation, re-import and mobile passed');
} finally {
  await browser.close();
}

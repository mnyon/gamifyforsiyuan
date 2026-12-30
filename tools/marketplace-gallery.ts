/** Build the store cover and comparison plates from isolated browser fixtures.
 * Run after both the map and adventure screenshot passes. Never reads a workspace.
 * Only the cover uses display typography. All other images retain the real UI.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const source = (name: string) => path.join('dist', 'dev', name + '.png');
const output = (name: string) => path.join('images', name + '.png');
const png = (file: string) => 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
const browser = await chromium.launch({
  channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
  headless: true,
});
try {
  const page = await browser.newPage({ offline: true });
  async function render(file: string, width: number, height: number, html: string) {
    await page.setViewportSize({ width, height });
    await page.setContent(
      '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#201d2a}img{display:block}</style>' +
        html,
    );
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    await page.screenshot({ path: file });
  }
  await render(
    'preview.png',
    1024,
    768,
    `<style>
 body{overflow:hidden;color:#fff2d3;font-family:"Segoe UI",sans-serif}
 .scene{position:absolute;height:100%;right:-181px;image-rendering:pixelated}
 main{position:absolute;inset:0;padding:65px 58px;background:linear-gradient(90deg,#140f20ed,#1c142992 34%,transparent 62%),radial-gradient(ellipse 59% 30% at 10% 102%,#120c19ee,transparent)}
 h1{font-size:116px;letter-spacing:-6px;line-height:1;margin:116px 0 0;font-weight:800;text-shadow:0 4px 15px #0f0d25}
 h1 span{display:block;font-size:68px;letter-spacing:-2px;line-height:1.25;font-weight:600}
 .route{display:flex;align-items:center;gap:16px;color:#ffda9a;font:600 20px "Segoe UI";letter-spacing:4px}
 .route img{width:54px;height:54px;filter:brightness(0) invert(92%) sepia(25%) saturate(850%) hue-rotate(325deg)}
 footer{position:absolute;bottom:67px;left:62px;font:600 29px "Microsoft YaHei UI";letter-spacing:3px}
 footer b{color:#ffce87;margin:0 12px;font:18px serif;vertical-align:middle}
 </style><img class="scene" src="${png(source('market-cafe'))}"><main>
 <div class="route"><img src="${png('icon.png')}">VAST SOUL</div>
 <h1>Gamify<span>for SiYuan</span></h1>
 <footer>笔记地图<b>✦</b>窗边手记<b>✦</b>冒险委托</footer></main>`,
  );
  await render(
    output('cafe-journal'),
    820,
    568,
    `<div style="display:flex;gap:20px;padding:20px;background:#271c21"><img src="${png(source('cafe-thread'))}"><img src="${png(source('cafe-keepsake'))}"></div>`,
  );
  await render(
    output('adventure-preview'),
    760,
    638,
    `<div style="display:flex;gap:32px;padding:20px;align-items:center">
 <div><img width="344" src="${png(source('skills-desktop'))}"></div>
 <img width="344" src="${png(source('wardrobe-desktop'))}"></div>`,
  );
  for (const [from, to] of [
    ['story-map-reading-fullscreen', 'note-map'],
    ['atlas-overview', 'parchment-atlas'],
    ['cafe-panorama', 'reading-cafe'],
    ['guided-reading', 'guided-reading'],
  ]) {
    fs.copyFileSync(source(from), output(to));
  }
} finally {
  await browser.close();
}

/**
 * Browser checks for adventure panels on desktop and mobile with fictional data.
 * The optional capture pass runs on desktop and writes the marketplace artwork.
 * Only public sprite images may leave the fixture; account requests are blocked.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { captureMarketplace } from './capture-marketplace.js';
import { mountAdventure } from './verify-adventure/fixture.js';
import { verifyDashboardAndSkills } from './verify-adventure/skills.js';
import { verifyInventory } from './verify-adventure/inventory.js';
import { verifyShopAndChest } from './verify-adventure/shop.js';
import { verifySceneFeedback } from './verify-adventure/feedback.js';
import { verifyLocalGuild } from './verify-adventure/guild.js';
const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(
  process.env.GAMIFY_RENDER_NODE_MODULES
    ? path.join(process.env.GAMIFY_RENDER_NODE_MODULES, '_adventure.cjs')
    : import.meta.url,
);
const { chromium } = require('playwright-core') as typeof import('playwright-core');
const capture = process.argv.includes('--screenshots');
const offline = process.argv.includes('--offline');
if (offline && capture) throw new Error('Marketplace screenshots require original sprites');
const code = fs.readFileSync(path.join(root, 'dist/dev/preview.js'), 'utf8');
const browser = await chromium.launch({
  channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
  headless: true,
});
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile
        ? { width: 320, height: 720 }
        : capture
          ? { width: 1120, height: 950 }
          : { width: 1280, height: 1050 },
      deviceScaleFactor: capture && !mobile ? 2 : 1,
      isMobile: mobile,
      hasTouch: mobile,
    });
    const page = await context.newPage();
    const fixture = await mountAdventure(page, root, mobile, offline, code);
    await verifyDashboardAndSkills(fixture);
    await verifyInventory(fixture);
    await verifyShopAndChest(fixture);
    await verifySceneFeedback(fixture);
    await verifyLocalGuild(fixture);
    if (capture && !mobile) await captureMarketplace(page, root);
    await page.evaluate(() => demo.view.destroy());
    assert.equal(await page.locator('#gamify-for-siyuan-view').count(), 0);
    fixture.assertRequests();
    console.log('Adventure UI passed: ' + (mobile ? 'mobile' : 'desktop'));
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await context.close();
  }
} finally {
  await browser.close();
}

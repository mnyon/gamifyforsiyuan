import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import type {} from '../dev/note-world/legacy/canvas/legacyTerrain.js';

const require = createRequire(
  process.env.GAMIFY_RENDER_NODE_MODULES
    ? path.join(process.env.GAMIFY_RENDER_NODE_MODULES, '_preview.cjs')
    : import.meta.url,
);
const { chromium } = require('playwright-core') as typeof import('playwright-core');
const browser = await chromium.launch({
  channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
  headless: true,
});
try {
  for (const name of [
    'caret-playground',
    'page-terrain',
    'reward-treatments',
    'reward-shaders',
    'coin-skin',
    'ice-cube',
  ]) {
    const page = await browser.newPage();
    const errors: string[] = [];
    const blocked = new Set<string>();
    // Count real draw calls: a shader that never renders would still pass every
    // DOM assertion, so the frame loop has to be observed from the inside.
    await page.addInitScript(() => {
      const scope = window as unknown as { __draws: number };
      scope.__draws = 0;
      const proto = window.WebGL2RenderingContext?.prototype;
      if (!proto) return;
      const drawArrays = proto.drawArrays;
      proto.drawArrays = function (this: WebGL2RenderingContext, ...args: unknown[]) {
        scope.__draws++;
        return Reflect.apply(drawArrays, this, args);
      } as typeof proto.drawArrays;
    });
    page.on('pageerror', (error) => errors.push(error.message));
    const html = await readFile(
      new URL('../dist/previews/' + name + '.html', import.meta.url),
      'utf8',
    );
    await page.route('**/*', (route) => {
      if (route.request().isNavigationRequest())
        return route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
      if (route.request().url().endsWith('/favicon.ico')) return route.abort();
      blocked.add(new URL(route.request().url()).host);
      return route.abort();
    });
    await page.goto('http://localhost:9876/' + name);
    if (name === 'caret-playground') {
      await page.locator('#all-effects').click();
      await page.locator('#progress').fill('95');
      await page.locator('#progress').dispatchEvent('input');
      assert.equal(await page.locator('#percent').textContent(), '95%');
      await page.locator('#reward').click();
      await page.locator('#maintenance').click();
      await page.locator('#theme').click();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      await page.locator('#demo').click();
      await page.locator('#demo').click();
    } else if (name === 'reward-treatments') {
      assert.equal(await page.locator('#treatments button').count(), 6);
      let previous = 0;
      for (const id of ['sigil', 'orbit', 'stamp', 'fountain', 'log', 'halo']) {
        await page.locator(`[data-treatment="${id}"]`).click();
        const status = (await page.locator('#status').textContent()) || '';
        const balance = Number(/余额 ([\d.]+)/.exec(status)?.[1]);
        assert.ok(balance > previous, id + ' must settle a reward');
        // The pill in the card must show the same number the effect announced.
        assert.equal(
          await page.evaluate(
            () =>
              document.querySelector('#gamify-for-siyuan-view')!.shadowRoot!.querySelector('.gold')!
                .textContent,
          ),
          balance.toFixed(2),
          id + ' must write the same balance into the counter',
        );
        previous = balance;
        await page.waitForTimeout(60);
      }
      await page.locator('#amount').fill('5');
      await page.locator('#amount').dispatchEvent('input');
      assert.equal(await page.locator('#amount-out').textContent(), '+5.00');
      await page.locator('#burst').click();
      await page.locator('.protyle-wysiwyg').click();
      await page.keyboard.type('光标在这里');
      assert.match((await page.locator('#status').textContent()) || '', /光标停在哪里/);

      // Reduced motion must keep the numbers and drop every displacement.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.locator('[data-treatment="fountain"]').click();
      assert.match((await page.locator('#status').textContent()) || '', /已退化为静态/);
      assert.equal(
        await page.evaluate(
          () =>
            document
              .querySelector('#gamify-for-siyuan-view')!
              .shadowRoot!.querySelectorAll('.fx-mote, .fx-arc, .fx-glyph, .fx-ring').length,
        ),
        0,
        'reduced motion must not spawn moving parts',
      );
      assert.equal(
        await page.evaluate(
          () =>
            document
              .querySelector('#gamify-for-siyuan-view')!
              .shadowRoot!.querySelectorAll('.fx-still').length,
        ),
        1,
        'reduced motion must leave one static caption',
      );
      await page.locator('#reduce').click();
      assert.match((await page.locator('#status').textContent()) || '', /临时开启动效/);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.locator('#reduce').click();
      assert.match((await page.locator('#status').textContent()) || '', /减少动态效果/);
    } else if (name === 'reward-shaders') {
      const draws = () => page.evaluate(() => (window as unknown as { __draws: number }).__draws);
      const capability = await page.locator('#capability').getAttribute('data-state');
      if (capability === 'missing') {
        // Headless machines without WebGL2 must at least show the fallback.
        assert.ok(await page.locator('.fx-fallback').first().isVisible());
      } else {
        assert.equal(capability, 'ready', 'every pass must compile');
        for (const pass of ['wisp', 'lumen', 'bloom', 'pool']) {
          const before = await draws();
          await page.locator(`[data-pass="${pass}"]`).click();
          await page.waitForTimeout(320);
          assert.ok((await draws()) > before, pass + ' must render frames');
          const status = (await page.locator('#status').textContent()) || '';
          assert.match(status, /余额 /, pass + ' must settle a reward');
        }
        // Switching to the live coin effect keeps working and stops the loop.
        await page.locator('[data-treatment="coin"]').click();
        await page.waitForTimeout(260);
        const settled = await draws();
        await page.waitForTimeout(220);
        assert.equal(await draws(), settled, 'the coin mode must not keep drawing');
        // Reduced motion: exactly one snapshot per settle, never a loop.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const snapshot = await draws();
        await page.locator('[data-treatment="shader"]').click();
        await page.waitForTimeout(300);
        assert.equal(await draws(), snapshot + 1, 'reduced motion draws one frame');
        assert.match((await page.locator('#status').textContent()) || '', /已退化为单帧/);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
      }
      assert.equal(await page.locator('#passes button').count(), 4);
      assert.equal(await page.locator('#treatments button').count(), 2);
      await page.locator('#amount').fill('5');
      await page.locator('#amount').dispatchEvent('input');
      assert.equal(await page.locator('#amount-out').textContent(), '+5.00');
      await page.locator('#reduce').click();
      assert.match((await page.locator('#status').textContent()) || '', /减少动态效果/);
    } else if (name === 'coin-skin') {
      type PanelRead = {
        coins: number;
        loot: string | null;
        clip: string;
        radius: string;
        face: string;
        cardHeight: number;
        counter: string | null;
        toast: string | null;
      };
      const readPanel = (skin: string): Promise<PanelRead> =>
        page.evaluate(`(() => {
          const root = document.querySelector('#host-${skin}').shadowRoot;
          const coin = root.querySelector('.coin-flight span');
          const glyph = coin ? getComputedStyle(coin) : null;
          const card = root.querySelector('.card');
          return {
            coins: root.querySelectorAll('.coin-flight').length,
            loot: root.querySelector('.loot-number')?.textContent ?? null,
            clip: glyph ? glyph.clipPath : '',
            radius: glyph ? glyph.borderRadius : '',
            face: glyph ? glyph.backgroundImage.slice(0, 40) : '',
            cardHeight: Math.round(card.getBoundingClientRect().height),
            counter: root.querySelector('.gold')?.textContent ?? null,
            toast: root.querySelector('.toast span')?.textContent ?? null,
          };
        })()`);
      // Both panels run the plugin's own CoinEffect; only the skin differs.
      await page.locator('#both').click();
      await page.waitForTimeout(150);
      const gold = await readPanel('gold');
      const gem = await readPanel('gem');
      assert.equal(gold.coins, 16, 'the live effect still throws 16 coins');
      assert.equal(gem.coins, 16, 'the gem skin reuses the same burst');
      assert.equal(gold.loot, '+1.25 金币');
      assert.equal(gem.loot, '+1.25 钻石', 'only the unit differs');
      assert.equal(gold.clip, 'none', 'gold keeps the round face');
      assert.match(gold.radius, /50%/);
      assert.match(gem.clip, /^polygon/, 'the gem face is a cut silhouette');
      assert.match(gem.face, /linear-gradient/, 'the gem face is cool, not gold');
      assert.ok(gold.cardHeight > 200 && gem.cardHeight > 200, 'the rig must not collapse');
      assert.equal(gold.counter, '84.50', 'the counter is the number, not the card');
      assert.equal(gold.toast, '获得 1.25 金币');
      // The flight is cleaned up by the effect itself, in both panels.
      await page.waitForTimeout(2600);
      const left = await page.evaluate(
        () =>
          document.querySelector('#host-gold')!.shadowRoot!.querySelectorAll('.coin-flight')
            .length +
          document.querySelector('#host-gem')!.shadowRoot!.querySelectorAll('.coin-flight').length,
      );
      assert.equal(left, 0, 'the effect must clean up after itself');
      // Reduced motion drops the burst but keeps the caption, as in production.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.locator('#fire-gold').click();
      await page.waitForTimeout(120);
      const reduced = await readPanel('gold');
      assert.equal(reduced.coins, 0, 'reduced motion must not launch coins');
      assert.equal(reduced.loot, '+1.25 金币', 'the caption still appears');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.locator('#amount').fill('5');
      await page.locator('#amount').dispatchEvent('input');
      assert.equal(await page.locator('#amount-out').textContent(), '+5.00');
    } else if (name === 'ice-cube') {
      type Cube = {
        s: string;
        blur: string;
        faces: number;
        spin: string;
        variant: string;
      };
      const readCube = (selector: string): Promise<Cube> =>
        page.evaluate(`(() => {
          const cube = document.querySelector(${JSON.stringify(selector)});
          const style = getComputedStyle(cube.querySelector('i'));
          return {
            s: getComputedStyle(cube).getPropertyValue('--s').trim(),
            blur: style.backdropFilter || style.webkitBackdropFilter || '',
            faces: cube.querySelectorAll('i').length,
            spin: getComputedStyle(cube).animationName,
            variant: cube.className,
          };
        })()`);
      // 4 sizes × 4 variants on the bench, 3 lanes × 8 in flight, 4 under the lens.
      assert.equal(await page.locator('#specimens .ice-cube').count(), 16);
      assert.equal(await page.locator('#lens .cell').count(), 4);
      assert.equal(await page.locator('#lens .cell .ice-cube').count(), 4);
      assert.deepEqual(
        await page.evaluate(() =>
          [...document.querySelectorAll('.flight')].map((lane) => lane.children.length),
        ),
        [8, 8, 8],
        'every lane must fly the same reel',
      );
      assert.equal(await page.locator('#faces').textContent(), '264');
      const bench = await readCube('#specimens .ice-cube');
      assert.equal(bench.faces, 6, 'a cube is six faces');
      assert.match(bench.blur, /blur\(/, 'frost is a backdrop blur');
      assert.match(bench.spin, /ice-spin/, 'the cube turns on its own');
      // Size reaches the bench, the lens and the lanes from one slider.
      await page.locator('#size').fill('34');
      await page.locator('#size').dispatchEvent('input');
      assert.equal(await page.locator('#size-out').textContent(), '34px');
      assert.equal((await readCube('#specimens .ice-cube')).s, '34px');
      assert.equal((await readCube('#lens .cell .ice-cube')).s, '34px');
      assert.equal((await readCube('#lane-dark .ice-cube')).s, '34px');
      // Frost is the only real cost in this recipe, so the switch must bite.
      await page.locator('#no-blur').check();
      assert.match(
        await page.evaluate(() =>
          getComputedStyle(document.querySelector('#specimens .ice-cube')!).getPropertyValue(
            '--blur',
          ),
        ),
        /^0px$/,
        'the frost switch must zero the blur even where the variant adds to it',
      );
      await page.locator('#no-blur').uncheck();
      assert.notEqual(
        await page.evaluate(() =>
          getComputedStyle(document.querySelector('#specimens .ice-cube')!).getPropertyValue(
            '--blur',
          ),
        ),
        '0px',
      );
      await page.locator('#ground button[data-ground="light"]').click();
      assert.ok(
        await page.evaluate(() => document.querySelector('.lane')!.classList.contains('light')),
      );
      // A still pose is what the reduced motion path should look like.
      await page.locator('#pose button[data-pose="still"]').click();
      assert.equal((await readCube('#specimens .ice-cube')).spin, 'none');
      await page.locator('#pose button[data-pose="spin"]').click();
      assert.match((await readCube('#specimens .ice-cube')).spin, /ice-spin/);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.locator('#replay').click();
      assert.match((await page.locator('#status').textContent()) || '', /减少动态效果/);
      assert.equal(
        await page.evaluate(
          () => getComputedStyle(document.querySelector('.ice-fly')!).animationName,
        ),
        'none',
        'reduced motion must stop the flight',
      );
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.locator('#replay').click();
      assert.match((await readCube('#lane-dark .ice-cube')).spin, /ice-spin/);
      await page.locator('#stress').click();
      await page.waitForTimeout(3200);
      assert.match((await page.locator('#status').textContent()) || '', /96 个磨砂面/);
      assert.equal(
        await page.locator('#specimens .ice-cube').count(),
        16,
        'the bench must survive',
      );
    } else {
      assert.equal(await page.locator('#page-select option').count(), 95);
      await page.locator('#add').click();
      assert.equal(await page.locator('#page-select option').count(), 96);
      await page.locator('#edit').click();
      await page.locator('#advance').click();
      await page.locator('#delete').click();
      assert.equal(await page.locator('#page-select option').count(), 95);
      await page.locator('#plus').click();
      await page.locator('#home').click();
      await page.locator('#show-links').uncheck();
    }
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.deepEqual(errors, [], name);
    // Effects must render offline; only Habitica's avatar art may touch the network.
    const art = ['cdn.habitica.com', 'habitica-assets.s3.amazonaws.com'];
    const allowed =
      name === 'reward-treatments' || name === 'reward-shaders'
        ? [...blocked].filter((host) => art.includes(host))
        : [];
    assert.deepEqual(
      [...blocked].filter((host) => !host.startsWith('localhost')),
      allowed,
      name + ' must run offline',
    );
    await page.close();
    console.log(name + ': offline interactions passed');
  }
} finally {
  await browser.close();
}

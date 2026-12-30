/**
 * Browser checks for adventure panels on desktop and mobile with fictional data.
 * The optional capture pass runs on desktop and writes the marketplace artwork.
 * Only public sprite images may leave the fixture; account requests are blocked.
 */
import { verifyTown } from './verify-town.js';
import { verifyWardrobe } from './verify-wardrobe.js';
import { verifyDashboard } from './verify-dashboard.js';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  adventureContent,
  adventureUser,
  adventureShops,
} from '../tests/fixtures/adventure-fixture.js';
import type { GuildSnapshot } from '../src/features/task/presentation/GuildPanel.js';
import { captureMarketplace } from './capture-marketplace.js';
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
const cache = path.resolve(process.env.GAMIFY_ART_CACHE || path.join(root, '.local', 'art-cache'));
if (!offline) fs.mkdirSync(cache, { recursive: true });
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
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let apiCalls = 0;
    let simulatedImages = 0;
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === 'habitica.com') {
        apiCalls++;
        return route.abort();
      }
      if (url.hostname === 'habitica-assets.s3.amazonaws.com') {
        if (offline) {
          simulatedImages++;
          return route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><rect width="90" height="90" fill="#888"/></svg>',
          });
        }
        const name = path.basename(url.pathname);
        const dest = path.join(cache, name);
        if (fs.existsSync(dest))
          return route.fulfill({ body: fs.readFileSync(dest), contentType: 'image/png' });
        const response = await route.fetch();
        if (response.ok()) {
          const body = await response.body();
          fs.writeFileSync(dest, body);
          return route.fulfill({ body, contentType: 'image/png' });
        }
        return route.abort();
      }
      if (url.pathname.startsWith('/plugins/gamify-for-siyuan/assets/'))
        return route.fulfill({
          body: fs.readFileSync(path.join(root, 'assets', path.basename(url.pathname))),
          contentType: 'image/png',
        });
      if (route.request().isNavigationRequest())
        return route.fulfill({
          body: '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body></body></html>',
          contentType: 'text/html; charset=utf-8',
        });
      return route.abort();
    });
    await page.addInitScript('globalThis.__name = value => value;');
    await page.goto('http://localhost:9876/');
    await page.evaluate(
      ({ code, mobile, content, user, shops }) => {
        document.body.style.cssText =
          'margin:0;background:#15131f;color:#eeeaf7;font:14px/1.7 "Segoe UI","Microsoft YaHei",sans-serif';
        document.body.innerHTML =
          '<aside style="position:absolute;left:65px;top:235px;width:495px"><small style="letter-spacing:3px;color:#b4e7ce">GAMIFY FOR SIYUAN</small><h1 style="font-size:39px;line-height:1.45">把冒险带到笔记旁</h1><p style="color:#b6acc6;font-size:17px">在思源里遇见同行的角色，探索笔记地图，<br>或在咖啡屋读一页旧笔记。</p><div style="margin-top:38px;border:1px solid #ffffff12;border-radius:14px;padding:25px;background:#211d2b;color:#b9adc8">☑ 整理今天的阅读笔记<br>☑ 留下一段新的想法<br>□ 为明天做一点准备</div></aside><div style="position:absolute;left:65px;bottom:24px;font-size:12px;color:#a69bb8">界面示例 · 虚构账户数据</div>';
        if (mobile) document.querySelector<HTMLElement>('aside')!.hidden = true;
        const lib = new Function('require', 'module', code + ';return GamifyPreview;')(
          () => ({ Plugin: class {} }),
          { exports: {} },
        ) as typeof import('../tests/fixtures/plugin-simulation/preview.js');
        const state = lib.newProgress();
        state.total = 14;
        let actions = 0;
        const outfits = new lib.LocalOutfits('test:fictional-rogue');
        const view = new lib.GamifyView({
          wardrobe: {
            scope: () => 'test:fictional-rogue',
            list: () => outfits.list(),
            save: (p) => outfits.save(p),
            remove: (p) => outfits.remove(p),
            apply: async (plan, progress) => {
              const gear: Partial<Record<typeof plan.set, Record<string, string>>> =
                user.items.gear;
              const n = Object.keys({ ...plan.original, ...plan.desired }).filter(
                (slot) =>
                  plan.original[slot as keyof typeof plan.original] !==
                  plan.desired[slot as keyof typeof plan.desired],
              ).length;
              gear[plan.set] = { ...plan.desired };
              actions += n;
              progress(n, n);
              view.update({ state, user, adventure: { content, shops } });
            },
          },
          css: lib.PLUGIN_CSS,
          story: new lib.Story(
            new lib.LocalStoryStore('dashboard', localStorage),
            lib.DEFAULT_STORY_CONTENT,
          ),
          coinSkinPreferences: new lib.CoinSkinPreferences('gamify-for-siyuan', 'preview'),
          onConnect: async () => {},
          onSound: () => {},
          onAdventureLoad: async () => {},
          onGuildCommand: async () => {},
          onAdventureAction: async (kind, key) => {
            actions++;
            await new Promise<void>((r) => setTimeout(r, 80));
            if (kind === 'equip') {
              // Simulated toggle, mirroring the official endpoint semantics.
              const equipped = user.items.gear.equipped as Record<string, string>;
              const slot = key.split('_')[0];
              if (equipped[slot] === key) delete equipped[slot];
              else equipped[slot] = key;
              view.update({ state, user, adventure: { content, shops } });
              return;
            }
            const gear = content.gear.flat[key as keyof typeof content.gear.flat];
            if (kind === 'buy' && gear) {
              user.stats.gp -= gear.value;
              (user.items.gear.owned as Record<string, boolean>)[key] = true;
              view.update({ state, user, adventure: { content, shops } });
              return;
            }
            return {
              armoire: {
                type: 'gear',
                dropKey: 'weapon_armoire_crystalCrescentStaff',
                dropText: content.gear.flat.weapon_armoire_crystalCrescentStaff.text,
              },
            };
          },
        });
        view.host.classList.toggle('mobile', mobile);
        view.host.dataset.theme = 'dark';
        view.update({
          state,
          user,
          adventure: { content, shops },
        });
        view.open();
        if (!mobile)
          view.card.style.cssText =
            'right:65px;top:25px;bottom:auto;max-height:calc(100dvh - 50px)';
        window.demo = { view, state, user, content, shops, actions: () => actions };
      },
      { code, mobile, content: adventureContent, user: adventureUser(), shops: adventureShops() },
    );
    const shadow = page.locator('#gamify-for-siyuan-view');
    const verifyTouchTargets = async (selector: string) => {
      if (!mobile) return;
      const targets = await shadow
        .locator(selector)
        .evaluateAll((elements) =>
          elements.map((element) => element.getBoundingClientRect().toJSON() as DOMRectReadOnly),
        );
      assert.ok(targets.length > 0, selector);
      for (const [index, box] of targets.entries()) {
        assert.ok(box.width >= 44 && box.height >= 44, selector);
        assert.ok(box.left >= 0 && box.right <= 320, selector);
        assert.ok(
          targets
            .slice(index + 1)
            .every(
              (other) =>
                box.right <= other.left ||
                other.right <= box.left ||
                box.bottom <= other.top ||
                other.bottom <= box.top,
            ),
          selector,
        );
      }
    };
    await page.waitForFunction(() =>
      [...demo.view.root.querySelectorAll<HTMLImageElement>('.avatar img')].every(
        (i) => i.complete,
      ),
    );
    await verifyTown(page, shadow, root, mobile);
    await verifyDashboard(page, shadow, root, mobile);
    assert.equal(await shadow.locator('.hp').count(), 0);
    assert.equal(await shadow.locator('.flow-canvas').count(), 1);
    assert.equal(await shadow.locator('.flow-state').textContent(), '静水');
    await verifyTouchTargets(
      'header .tools .icon, .map-toggle, .bag-entry, .guild-entry, .shop-entry, .cafe-entry, .flow-vitals summary',
    );
    for (const theme of ['dark', 'light'] as const) {
      const visible = await page.evaluate((theme) => {
        const { view } = demo;
        view.host.dataset.theme = theme;
        view.flow.setProfile(view.flow.profileId);
        const { canvas } = view.flow;
        const { width, height } = canvas;
        const rowHeight = Math.round(height / 2);
        const { data } = canvas
          .getContext('2d')!
          .getImageData(0, Math.round(height / 4), width, rowHeight);
        const panelLevel = theme === 'light' ? 250 : 31;
        // Require a visible crest near the center of every column across the middle half.
        for (let x = Math.ceil(width / 4); x < (width * 3) / 4; x++) {
          let contrast = 0;
          for (let y = 0; y < rowHeight; y++) {
            const offset = (y * width + x) * 4;
            contrast = Math.max(
              contrast,
              Math.abs(data[offset + 1] - panelLevel) * (data[offset + 3] / 255),
            );
          }
          if (contrast < 45) return false;
        }
        return true;
      }, theme);
      assert.ok(visible, `Quiet flow has a visible crest in the ${theme} theme`);
    }
    await page.evaluate(() => {
      const { view } = demo;
      view.host.dataset.theme = 'dark';
      view.flow.setProfile(view.flow.profileId);
    });
    assert.equal(
      await page.evaluate(() => {
        const previous = demo.view.flow.profileId;
        demo.view.flow.setProfile('jade-current');
        const switched = demo.view.flow.profileId;
        demo.view.flow.setProfile(previous);
        return switched;
      }),
      'jade-current',
    );
    assert.equal(
      await page.evaluate(() => {
        const today = new Date().toLocaleDateString('sv-SE');
        demo.view.update({
          state: demo.state,
          user: demo.user,
          activity: {
            days: {
              [today]: {
                inserted: 1600,
                deleted: 0,
                maintenance: 0,
                todos: 2,
                blocks: 12,
              },
            },
            devices: 2,
            updatedAt: Date.now(),
            source: 'shared',
          },
          adventure: { content: demo.content, shops: demo.shops },
        });
        return demo.view.root.querySelector('.flow-state')?.textContent;
      }),
      '丰盈',
    );
    await page.evaluate(() =>
      demo.view.update({
        state: demo.state,
        user: demo.user,
        adventure: { content: demo.content, shops: demo.shops },
      }),
    );
    assert.equal(await shadow.locator('.skill-limited').count(), 2);
    for (const klass of ['rogue', 'warrior', 'wizard', 'healer'] as const) {
      const skills = await page.evaluate((klass) => {
        demo.user.stats.class = klass;
        demo.view.update({
          state: demo.state,
          user: demo.user,
          adventure: { content: demo.content, shops: demo.shops },
        });
        return [...demo.view.root.querySelectorAll<HTMLButtonElement>('.skill')].map((b) => ({
          disabled: b.classList.contains('skill-limited'),
          label: b.getAttribute('aria-label'),
        }));
      }, klass);
      assert.equal(skills.length, 4);
      assert.ok(skills.some((s) => !s.disabled));
      if (!mobile)
        await shadow
          .locator('.skills')
          .screenshot({ path: path.join(root, 'dist/dev/skills-' + klass + '.png') });
      const targeted = Object.values(adventureContent.spells[klass]).filter(
        (s) => !['party', 'self'].includes(s.target),
      );
      for (const spell of targeted)
        assert.ok(skills.find((s) => s.label?.startsWith(spell.text + '，'))!.disabled);
    }
    await page.evaluate(() => {
      demo.user.stats.class = 'rogue';
      demo.view.update({
        state: demo.state,
        user: demo.user,
        adventure: { content: demo.content, shops: demo.shops },
      });
      (demo.view.root.activeElement as HTMLElement | null)?.blur();
    });
    const guild = shadow.getByRole('button', { name: '冒险家协会' });
    await guild.click();
    const guildPanel = shadow.getByRole('region', { name: '任务委托' });
    assert.equal(await guildPanel.getByRole('listitem').count(), 3);
    assert.equal(await guildPanel.getByText('任务预览，暂不可领取。').isVisible(), true);
    assert.equal(await shadow.locator('.identity').isVisible(), false);
    assert.equal(
      await guildPanel.evaluate((panel) => panel.scrollWidth <= panel.clientWidth),
      true,
    );
    await page.evaluate(() => (demo.view.host.dataset.theme = 'light'));
    const headingColor = await guildPanel
      .getByRole('heading', { name: '任务委托' })
      .evaluate((el) => ({
        heading: getComputedStyle(el).color,
        host: getComputedStyle((el.getRootNode() as ShadowRoot).host).color,
      }));
    assert.equal(headingColor.heading, headingColor.host);
    await page.evaluate(() => (demo.view.host.dataset.theme = 'dark'));
    const guildBack = guildPanel.getByRole('button', { name: '返回角色' });
    await verifyTouchTargets('.adventure-guild .back');
    assert.equal(
      await guildBack.evaluate(
        (button) => button === (button.getRootNode() as ShadowRoot).activeElement,
      ),
      true,
    );
    await guildBack.press('Enter');
    assert.equal(
      await guild.evaluate(
        (button) => button === (button.getRootNode() as ShadowRoot).activeElement,
      ),
      true,
    );
    assert.equal(await guildPanel.isVisible(), false);
    await shadow.locator('.skill-limited').first().press('Enter');
    const detail = shadow.locator('.skill-detail');
    assert.ok(await detail.isVisible());
    assert.ok(await detail.locator('.primary').isDisabled());
    assert.match(await detail.innerText(), /指定任务/);
    await page.keyboard.press('Escape');
    assert.equal(await detail.isVisible(), false);
    const party = shadow.locator('[data-skill-key="toolsOfTrade"]');
    if (mobile) await party.tap();
    else await party.click();
    assert.equal(await detail.locator('.skill-cost').textContent(), '法力 124 → 99 MP');
    assert.equal(await page.evaluate(() => demo.actions()), 0);
    await shadow.locator('.skill-section').screenshot({
      path: path.join(root, 'dist/dev/skills-' + (mobile ? 'mobile' : 'desktop') + '.png'),
    });
    await page.evaluate(() => {
      const { view, state, user, content, shops } = demo;
      view.update({
        state,
        user: { ...user, stats: { ...user.stats, mp: 5 } },
        adventure: { content, shops },
      });
    });
    assert.match(await detail.innerText(), /还差 20 MP/);
    assert.ok(await detail.locator('.primary').isDisabled());
    await page.evaluate(() => {
      const { view, state, user, content, shops } = demo;
      view.update({ state, user, adventure: { content, shops } });
    });
    await detail.locator('.primary').click();
    assert.equal(await page.evaluate(() => demo.actions()), 0);
    await shadow.locator('.adventure-sheet .primary').click();
    await page.waitForFunction(() => demo.view.adventure.overlay.hidden);
    assert.equal(await page.evaluate(() => demo.actions()), 1);
    const pending = await page.evaluate(async () => {
      const { view, state, user, content, shops } = demo;
      const panel = view.adventure;
      const load = panel.onLoad;
      view.update({ state, user, adventure: { shops } });
      let fail!: (error: Error) => void;
      panel.onLoad = () =>
        new Promise<void>((_, reject) => {
          fail = reject;
        });
      const previous = panel.navigate('bag');
      const retry = view.root.querySelector<HTMLElement>('.bag-detail .shop-retry')!;
      const hidden = retry.getClientRects().length === 0;
      await panel.navigate('home');
      fail(new Error('过期请求'));
      await previous;
      const stale = view.root.querySelector('.adventure-status')!.textContent;
      panel.onLoad = async () => {
        throw new Error('读取失败');
      };
      await panel.navigate('bag');
      panel.onLoad = async () => {
        view.update({ state, user, adventure: { content, shops } });
        panel.onLoad = load;
      };
      return { hidden, stale };
    });
    assert.deepEqual(pending, { hidden: true, stale: '' });
    await shadow.getByRole('button', { name: '重新读取背包' }).click();
    await verifyTouchTargets('.adventure-bag .back, .bag-tabs button');
    const bagSearch = shadow.getByRole('searchbox', { name: '搜索背包物品' });
    const selectedSlot = shadow.locator('.bag-slot[aria-pressed="true"]');
    const checkFocus = async (selector: string) =>
      assert.equal(
        await shadow.locator(selector).evaluate((el) => el.matches(':focus')),
        true,
        selector,
      );
    await bagSearch.evaluate((el) => {
      (el as HTMLInputElement).value = 'niu';
      el.dispatchEvent(new InputEvent('input', { isComposing: true }));
    });
    assert.equal(await shadow.locator('button.bag-slot').count(), 10);
    await bagSearch.fill('  ＭＩＬＫ  ');
    assert.equal(await shadow.locator('.bag-detail h3').textContent(), '牛奶');
    await verifyTouchTargets('.adventure-bag .catalog-search input, .adventure-bag .catalog-clear');
    await bagSearch.fill('不存在');
    assert.equal(await shadow.locator('.bag-grid').isVisible(), false);
    assert.match(await shadow.locator('.bag-detail').innerText(), /没找到/);
    await bagSearch.press('Escape');
    assert.equal(await bagSearch.inputValue(), '');
    await bagSearch.evaluate((el) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          isComposing: true,
          bubbles: true,
          composed: true,
        }),
      ),
    );
    assert.equal(await bagSearch.isVisible(), true);
    await bagSearch.press('Escape');
    await checkFocus('.bag-entry');
    await shadow.locator('.bag-entry').click();
    await selectedSlot.press('Home');
    await selectedSlot.press('ArrowDown');
    const slots = shadow.locator('button.bag-slot');
    assert.equal(
      await selectedSlot.getAttribute('data-key'),
      await slots.nth(4).getAttribute('data-key'),
    );
    await selectedSlot.press('ArrowRight');
    assert.equal(
      await selectedSlot.getAttribute('data-key'),
      await slots.nth(5).getAttribute('data-key'),
    );
    await checkFocus('.bag-slot.selected');
    await selectedSlot.press('Home');
    await shadow.locator('.toast').waitFor({ state: 'hidden' });
    await shadow.locator('.card').screenshot({
      path: path.join(root, mobile ? 'dist/dev/bag-mobile.png' : 'dist/dev/bag-desktop.png'),
    });
    assert.equal(await shadow.locator('.bag-slot[aria-label]').count(), 10);
    await shadow.getByRole('button', { name: '食物', exact: true }).click();
    assert.equal(await shadow.locator('.bag-slot[aria-label]').count(), 3);
    await shadow.locator('.bag-slot[aria-label]').last().click();
    assert.ok(await shadow.locator('.bag-detail h3').textContent());
    await shadow.getByRole('button', { name: '全部', exact: true }).click();
    assert.equal(
      await shadow
        .locator('.bag-tabs button')
        .first()
        .evaluate((el) => getComputedStyle(el).fontSize),
      '11px',
    );
    // Equip loop: unequip a worn item, the avatar must follow, then wear it again.
    await shadow.getByRole('button', { name: '装备', exact: true }).click();
    const wornCount = await shadow.locator('.bag-slot[aria-label*="已装备"]').count();
    const layerCount = () =>
      page.evaluate(() => demo.view.root.querySelectorAll('.avatar img').length);
    const layersBefore = await layerCount();
    await shadow.locator('.bag-slot[aria-label*="已装备"]').first().click();
    await shadow.locator('.bag-detail .primary').click();
    const preview = shadow.locator('.gear-preview');
    assert.equal(await preview.locator('figcaption').textContent(), '卸下预览');
    assert.equal((await preview.locator('.character-layer').count()) > 0, true);
    assert.equal(await page.evaluate(() => demo.actions()), 1);
    await shadow.getByRole('dialog').getByRole('button', { name: '返回' }).click();
    assert.equal(await layerCount(), layersBefore);
    assert.equal(await shadow.locator('.bag-slot[aria-label*="已装备"]').count(), wornCount);
    await shadow.locator('.bag-detail .primary').click();
    await shadow.locator('.adventure-sheet .primary').click();
    await page.waitForFunction(() => demo.view.adventure.overlay.hidden);
    assert.equal(await shadow.locator('.bag-slot[aria-label*="已装备"]').count(), wornCount - 1);
    assert.equal(await layerCount(), layersBefore - 1);
    await shadow.locator('.bag-detail .primary').click();
    assert.equal(await preview.locator('figcaption').textContent(), '穿戴预览');
    await page.screenshot({ path: path.join(root, 'dist/dev/gear-preview.png') });
    await shadow.locator('.adventure-sheet .primary').click();
    await page.waitForFunction(() => demo.view.adventure.overlay.hidden);
    assert.equal(await shadow.locator('.bag-slot[aria-label*="已装备"]').count(), wornCount);
    assert.equal(await layerCount(), layersBefore);
    await checkFocus('.bag-slot.selected');
    assert.equal(await page.evaluate(() => demo.actions()), 3);
    await shadow.getByRole('button', { name: '全部', exact: true }).click();
    await verifyWardrobe(page, shadow, root, mobile);
    await shadow.locator('.adventure-bag .back').click();
    await shadow.locator('.shop-entry').click();
    assert.equal(await shadow.locator('.product').count(), 5);
    const shopSearch = shadow.getByRole('searchbox', { name: '搜索本店商品' });
    const available = shadow.getByRole('button', { name: '仅看可购' });
    await shopSearch.fill('药水');
    await verifyTouchTargets(
      '.adventure-shop .catalog-search input, .adventure-shop .catalog-search button',
    );
    assert.equal(await shadow.locator('.product').count(), 1);
    await shadow.getByRole('button', { name: '清空搜索' }).click();
    await checkFocus('.adventure-shop input');
    await shadow.locator('.toast').waitFor({ state: 'hidden' });
    await shadow.locator('.card').screenshot({
      path: path.join(root, mobile ? 'dist/dev/shop-mobile.png' : 'dist/dev/shop-desktop.png'),
    });
    // Each price carries the official currency art plus the currency word, so a
    // gem price can never be mistaken for a gold price at a glance.
    const prices = await page.evaluate(() =>
      [...demo.view.root.querySelectorAll<HTMLElement>('.product')].map((card) => ({
        currency: card.dataset.currency,
        icon: card.querySelector<HTMLImageElement>('.price .price-art')?.getAttribute('src') || '',
        value: card.querySelector('.price .price-value')?.textContent || '',
        unit: card.querySelector('.price .price-unit')?.textContent || '',
      })),
    );
    assert.deepEqual(
      prices.map((p) => [p.currency, p.unit]),
      [
        ['gold', '金币'],
        ['gold', '金币'],
        ['gold', '金币'],
        ['gold', '金币'],
        ['gold', '金币'],
      ],
    );
    for (const price of prices) assert.match(price.icon, /\/shop_gold\.png$/);
    assert.match(prices[0]!.value, /^\d/);
    const gemArt = await page.evaluate(() => {
      const shops = structuredClone(demo.shops);
      const featured = shops.market.featured.items[0]!;
      featured.currency = 'gems';
      featured.value = 3;
      demo.view.update({
        state: demo.state,
        user: demo.user,
        adventure: { content: demo.content, shops },
      });
      const card = demo.view.root.querySelector<HTMLElement>('.product')!;
      const icon = card.querySelector<HTMLImageElement>('.price .price-art');
      return {
        currency: card.dataset.currency,
        icon: icon?.getAttribute('src') || '',
        alt: icon?.getAttribute('alt') || '',
        value: card.querySelector('.price .price-value')?.textContent || '',
        unit: card.querySelector('.price .price-unit')?.textContent || '',
        blocked: card.querySelector('.gap')?.textContent || '',
      };
    });
    await available.click();
    assert.equal(await shadow.locator('.product[data-currency="gems"], .product .gap').count(), 0);
    assert.ok((await shadow.locator('.product').count()) > 0);
    await available.click();
    assert.equal(gemArt.currency, 'gems');
    assert.match(gemArt.icon, /\/Pet_Currency_Gem2x\.png$/);
    assert.equal(gemArt.alt, '宝石');
    assert.equal(gemArt.value, '3');
    assert.equal(gemArt.unit, '宝石');
    assert.match(gemArt.blocked, /官方商店/);
    // The buy dialog repeats the currency art next to the price.
    await shadow.locator('.product').first().click();
    const dialogPrice = await page.evaluate(() =>
      [...demo.view.adventure.overlay.querySelectorAll<HTMLElement>('.dialog-price')].map((p) => ({
        icon: p.querySelector<HTMLImageElement>('.price-art')?.getAttribute('src') || '',
        value: p.querySelector('.price-value')?.textContent || '',
        unit: p.querySelector('.price-unit')?.textContent || '',
        link: !!demo.view.adventure.overlay.querySelector('.official-shop-link'),
      })),
    );
    assert.equal(dialogPrice.length, 1);
    assert.match(dialogPrice[0]!.icon, /\/Pet_Currency_Gem2x\.png$/);
    assert.equal(dialogPrice[0]!.value, '3');
    assert.equal(dialogPrice[0]!.unit, '宝石');
    assert.equal(dialogPrice[0]!.link, true, 'gem dialog links to the official shop');
    await shadow.locator('[data-dismiss]').click();
    // A purchase empties the shop cache; the shelf must refill itself instead of
    // showing a blank panel until the player leaves and returns.
    const afterPurchase = await page.evaluate(async () => {
      const shops = demo.shops;
      const item = shops.market.featured.items[0]!;
      item.currency = 'gold';
      demo.view.update({
        state: demo.state,
        user: demo.user,
        adventure: { content: demo.content, shops },
      });
      demo.view.update({
        state: demo.state,
        user: demo.user,
        adventure: { content: demo.content, shops: null },
      });
      const blank = demo.view.root.querySelectorAll('.product').length;
      const state = demo.view.root.querySelector('.shop-state')?.textContent || '';
      const retry = !!demo.view.root.querySelector('.shop-state .shop-retry');
      demo.view.update({
        state: demo.state,
        user: demo.user,
        adventure: { content: demo.content, shops },
      });
      return { blank, state, retry, restored: demo.view.root.querySelectorAll('.product').length };
    });
    assert.equal(afterPurchase.blank, 0);
    assert.equal(afterPurchase.state, '商品尚未读取到。重新读取商品');
    assert.equal(afterPurchase.retry, true);
    assert.equal(afterPurchase.restored, 5);
    await shadow.locator('.product').filter({ hasText: '治疗药水' }).click();
    await shadow.locator('[data-dismiss]').click();
    assert.equal(await shadow.getByText('可以购买', { exact: true }).count(), 0);
    await shadow.locator('.product').filter({ hasText: '魔法宝箱' }).click();
    await shadow.locator('.adventure-sheet .primary').click();
    await page.waitForFunction(() => !!demo.view.adventure.chest);
    await shadow.locator('.opening .primary').click();
    await page.waitForFunction(() => demo.view.adventure.chest?.revealed);
    assert.equal(await shadow.locator('.opening h3').textContent(), '水晶新月法杖');
    assert.equal(await page.evaluate(() => demo.actions()), 6);
    await shadow.locator('.opening [data-dismiss]').click();
    for (const result of [
      { type: 'food', dropKey: 'Meat', dropText: '肉' },
      { type: 'experience', value: 27 },
    ]) {
      await page.evaluate((drop) => {
        demo.view.adventure.openChest(
          drop.type === 'food'
            ? { name: '肉', notes: '', image: 'Pet_Food_Meat', type: 'food' }
            : { name: '经验 +27', notes: '', type: 'experience' },
        );
        demo.view.adventure.revealChest();
      }, result);
      await shadow.locator('.opening [data-dismiss]').click();
    }
    // Scene feedback: progress ambient, reward cheer and rare sky events.
    await page.evaluate(() => demo.view.editingFeedback({ progress: 0.8 }));
    assert.ok(
      await page.evaluate(
        () =>
          Number(
            demo.view.root
              .querySelector<HTMLElement>('.scene')!
              .style.getPropertyValue('--approach'),
          ) > 0.7,
      ),
      'pedestal ambient must follow progress',
    );
    await page.evaluate(() => demo.view.rewardFeedback(1, {}));
    assert.ok(
      await page.evaluate(() =>
        demo.view.root.querySelector('.avatar')!.classList.contains('cheer'),
      ),
      'reward must cheer the avatar',
    );
    await page.evaluate(() => demo.view.meteor());
    assert.ok(await page.evaluate(() => !!demo.view.root.querySelector('.meteor')));
    await page.evaluate(() => demo.view.moonBloom());
    assert.ok(
      await page.evaluate(() =>
        demo.view.root.querySelector('.moon-halo')!.classList.contains('bloom'),
      ),
    );
    await page.waitForTimeout(1500);
    // Idle avatar: breathing wrapper, gear follow-through, glints and motes.
    assert.ok(
      await page.evaluate(() => {
        const body = demo.view.root.querySelector('.avatar-body');
        return !!body && getComputedStyle(body).animationName.includes('avatar-idle');
      }),
      'avatar must breathe',
    );
    assert.ok(await page.evaluate(() => !!demo.view.root.querySelector('.avatar-fidget')));
    assert.ok(
      await page.evaluate(() => demo.view.root.querySelectorAll('.glint').length >= 2),
      'weapon and shield must carry masked glints',
    );
    assert.equal(
      await page.evaluate(() => demo.view.root.querySelectorAll('.mote-ambient').length),
      4,
    );
    assert.ok(
      await page.evaluate(() => {
        const weapon = demo.view.root.querySelector('.avatar img.layer-weapon');
        return !!weapon && getComputedStyle(weapon).animationName === 'weapon-sway';
      }),
      'weapon must sway with a lagged phase',
    );
    await shadow.locator('.adventure-shop .back').click();
    assert.ok(await shadow.locator('.shop-entry').evaluate((el) => el.matches(':focus')));
    const overflow = await page.evaluate(() => {
      const c = demo.view.card;
      return c.scrollWidth - c.clientWidth;
    });
    assert.ok(overflow <= 1, 'panel must not overflow horizontally');
    await page.evaluate(() => {
      demo.view.host.dataset.theme = 'light';
    });
    assert.ok(
      await page.evaluate(() => demo.view.card.scrollWidth - demo.view.card.clientWidth <= 1),
      'light panel must not overflow',
    );
    const skillTheme = await page.evaluate(() => {
      const { root, host } = demo.view;
      const style = (selector: string) => getComputedStyle(root.querySelector(selector)!);
      return {
        labels: [style('.skill-section .section-label').color, style('.skill-guidance').color],
        shellMuted: getComputedStyle(host).getPropertyValue('--muted').trim(),
        scene: style('.skills').backgroundColor,
        sceneForeground: style('.skill').color,
      };
    });
    assert.equal(skillTheme.shellMuted, '#706681');
    assert.deepEqual(skillTheme.labels, ['rgb(112, 102, 129)', 'rgb(112, 102, 129)']);
    assert.equal(skillTheme.scene, 'rgb(33, 30, 48)');
    assert.equal(skillTheme.sceneForeground, 'rgb(238, 234, 247)');
    await page.evaluate(() => {
      demo.view.host.dataset.theme = 'dark';
    });
    await page.evaluate(() => {
      demo.view.settings(true);
    });
    assert.equal(await shadow.locator('.settings').isVisible(), true);
    await page.evaluate(() => demo.view.settings(false));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => {
      demo.view.adventure.openChest({ name: '经验 +27', notes: '', type: 'experience' });
      demo.view.adventure.revealChest();
    });
    assert.equal(await shadow.locator('.rays').isVisible(), false);
    await shadow.locator('.opening [data-dismiss]').click();
    await page.evaluate(() => {
      const guild = { day: '2026-12-11', busy: false, enabled: true, localOnly: true };
      demo.view.update({ state: demo.state, adventure: { guild } });
    });
    const guildEntry = shadow.getByRole('button', { name: '冒险家协会' });
    assert.equal(await shadow.locator('.player-crest').isVisible(), false);
    assert.equal(await shadow.locator('.shop-entry').isVisible(), false);
    assert.equal(await shadow.locator('.habitica-entry').isVisible(), true);
    await guildEntry.click();
    const localGuildPanel = shadow.getByRole('region', { name: '任务委托' });
    await localGuildPanel.getByRole('button', { name: '抽取今日委托' }).waitFor();
    assert.equal(
      await localGuildPanel.getByText('从思源笔记和未完成的待办中抽取今日委托。').isVisible(),
      true,
    );
    assert.equal(
      await localGuildPanel.getByRole('group', { name: '下次抽卡的任务类型' }).isVisible(),
      false,
    );
    assert.equal(await shadow.locator('.settings').isVisible(), false);
    const history = localGuildPanel.locator('.guild-history');
    assert.equal(await history.isVisible(), false);
    const marks = localGuildPanel.getByRole('region', { name: '协会印记' });
    assert.equal(await marks.getByText('未获得', { exact: true }).count(), 3);
    assert.equal(await marks.getByText('已获得', { exact: true }).count(), 0);
    await page.evaluate(() => {
      const guild = {
        day: '2026-12-12',
        busy: false,
        enabled: true,
        localOnly: true,
        completedTypes: ['todo', 'write'] as const,
        history: [
          { type: 'write' as const },
          { type: 'todo' as const, completedAt: Date.UTC(2026, 11, 11, 12) },
        ],
      };
      demo.view.update({ state: demo.state, adventure: { guild } });
    });
    await history.getByText('近期已完成的委托', { exact: true }).click();
    assert.equal(await marks.getByText('已获得', { exact: true }).count(), 2);
    assert.match(
      await marks.getByRole('listitem').filter({ hasText: '未获得' }).innerText(),
      /整理/,
    );
    const rows = history.getByRole('listitem');
    assert.match(await rows.nth(0).innerText(), /待办委托/);
    assert.equal(
      await rows.nth(0).locator('time').getAttribute('datetime'),
      '2026-12-11T12:00:00.000Z',
    );
    assert.equal(await rows.nth(1).innerText(), '写作委托');
    assert.ok(
      await page.evaluate(() => demo.view.card.scrollWidth - demo.view.card.clientWidth <= 1),
    );
    assert.equal(
      await localGuildPanel.getByRole('button', { name: '抽取今日委托' }).isVisible(),
      true,
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const completedGuild = await page.evaluate((): GuildSnapshot => {
      const completedAt = Date.now();
      const run: NonNullable<GuildSnapshot['run']> = {
        accountId: null,
        id: 'guild-complete-test',
        definitionId: 'todo-1',
        startedAt: completedAt - 60_000,
        observedAt: completedAt,
        objective: {
          kind: 'page-text-delta',
          pageId: 'guild-complete-page',
          direction: 'increase',
          count: 40,
          baseline: 0,
          value: 40,
        },
        rewards: [],
        editEventIds: [],
        completion: {
          accountId: null,
          taskRunId: 'guild-complete-test',
          completedAt,
          rewards: [],
        },
      };
      const round: NonNullable<GuildSnapshot['round']> = {
        id: 'guild-complete-round',
        day: '2026-12-12',
        offerIds: ['todo-1'],
        skipped: [],
        rerolled: false,
        local: true,
      };
      const base = { round, run, busy: false, enabled: true, localOnly: true };
      return { ...base, day: '2026-12-12' };
    });
    await page.evaluate((guild: GuildSnapshot) => {
      demo.view.update({ state: demo.state, adventure: { guild } });
    }, completedGuild);
    assert.equal(await localGuildPanel.locator('.guild-offer').count(), 1);
    assert.match(await localGuildPanel.locator('.guild-progress').innerText(), /任务已完成/);
    assert.equal(
      await localGuildPanel.getByText('本次委托已完成，可以继续抽取下一轮。').isVisible(),
      true,
    );
    assert.equal(
      await localGuildPanel.getByRole('button', { name: '抽取下一轮委托' }).isVisible(),
      true,
    );
    await page.waitForFunction(
      () => demo.view.root.querySelectorAll('.particles .confetti').length > 0,
    );
    await page.waitForFunction(
      () => demo.view.root.querySelectorAll('.adventure-guild .guild-offer').length === 0,
      undefined,
      { timeout: 5000 },
    );
    assert.equal(
      await localGuildPanel.getByText('从思源笔记和未完成的待办中抽取下一轮委托。').isVisible(),
      true,
    );
    assert.equal(await localGuildPanel.evaluate((panel) => panel.dataset.completed), 'true');
    assert.equal(
      await localGuildPanel.getByRole('button', { name: '抽取下一轮委托' }).isVisible(),
      true,
    );
    assert.equal(await localGuildPanel.locator('.guild-offer').count(), 0);
    await localGuildPanel.getByRole('button', { name: '返回' }).click();
    assert.equal(await guildEntry.isVisible(), true);
    assert.ok(await guildEntry.evaluate((el) => el.matches(':focus')));
    assert.equal(await localGuildPanel.isVisible(), false);
    if (capture && !mobile) await captureMarketplace(page, root);
    await page.evaluate(() => demo.view.destroy());
    assert.equal(await page.locator('#gamify-for-siyuan-view').count(), 0);
    assert.equal(apiCalls, 0);
    if (offline) assert.ok(simulatedImages > 0, 'Offline sprite fixture was exercised');
    assert.deepEqual(errors, []);
    console.log('Adventure UI passed: ' + (mobile ? 'mobile' : 'desktop'));
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await context.close();
  }
} finally {
  await browser.close();
}

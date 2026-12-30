import type { Page } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  adventureContent,
  adventureUser,
  adventureShops,
} from '../../tests/fixtures/adventure-fixture.js';

export async function mountAdventure(
  page: Page,
  root: string,
  mobile: boolean,
  offline: boolean,
  code: string,
) {
  const cache = path.resolve(
    process.env.GAMIFY_ART_CACHE || path.join(root, '.local', 'art-cache'),
  );
  if (!offline) fs.mkdirSync(cache, { recursive: true });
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
      ) as typeof import('../../tests/fixtures/plugin-simulation/preview.js');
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
            const gear: Partial<Record<typeof plan.set, Record<string, string>>> = user.items.gear;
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
        view.card.style.cssText = 'right:65px;top:25px;bottom:auto;max-height:calc(100dvh - 50px)';
      window.demo = { view, state, user, content, shops, actions: () => actions };
    },
    { code, mobile, content: adventureContent, user: adventureUser(), shops: adventureShops() },
  );
  const shadow = page.locator('#gamify-for-siyuan-view');
  const checkFocus = async (selector: string) =>
    assert.equal(
      await shadow.locator(selector).evaluate((el) => el.matches(':focus')),
      true,
      selector,
    );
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

  return {
    page,
    shadow,
    root,
    mobile,
    verifyTouchTargets,
    checkFocus,
    assertRequests() {
      assert.equal(apiCalls, 0);
      if (offline) assert.ok(simulatedImages > 0, 'Offline sprite fixture was exercised');
      assert.deepEqual(errors, []);
    },
  };
}
export type AdventureFixture = Awaited<ReturnType<typeof mountAdventure>>;

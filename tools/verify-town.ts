import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page, Locator } from 'playwright-core';

export async function verifyTown(page: Page, shadow: Locator, root: string, mobile: boolean) {
  const scene = shadow.locator('.scene');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [time, h] of [
    ['dawn', 8],
    ['day', 13],
    ['dusk', 16],
    ['night', 22],
  ] as const) {
    await page.evaluate((h) => demo.view.sky.refresh(new Date(2026, 11, 23, h)), h);
    assert.equal(await scene.getAttribute('data-time'), time);
    await scene.screenshot({
      path: path.join(
        root,
        'dist/dev/town-' + (mobile ? 'mobile' : 'desktop') + '-' + time + '.png',
      ),
    });
  }
  for (const [key, variant] of [
    ['a', 'grove'],
    ['b', 'shore'],
  ] as const) {
    await page.evaluate((id) => demo.view.sky.visitRegion(id), key);
    assert.equal(await scene.getAttribute('data-camp'), variant);
    assert.ok(await scene.locator('.town-' + variant).isVisible());
    await scene.screenshot({
      path: path.join(
        root,
        'dist/dev/town-' + (mobile ? 'mobile' : 'desktop') + '-' + variant + '.png',
      ),
    });
  }
  await page.evaluate(() => demo.view.sky.visitRegion());
  assert.equal(await scene.getAttribute('data-camp'), 'hill');
  for (const mount of [false, true]) {
    const clear = await page.evaluate((mount) => {
      const { view, state, user, content, shops } = demo;
      view.update({
        state,
        user: {
          ...user,
          items: {
            ...user.items,
            currentMount: mount ? user.items.currentMount : '',
            currentPet: mount ? user.items.currentPet : '',
          },
        },
        adventure: { content, shops },
      });
      const scene = view.root.querySelector('.scene')!;
      let rain = false;
      for (let day = 1; day <= 31; day++) {
        view.sky.refresh(new Date(2026, 11, day, 13));
        if (scene.getAttribute('data-weather') === 'rain') {
          rain = true;
          break;
        }
      }
      return rain && getComputedStyle(scene.querySelector('.town-rain')!).animationName === 'none';
    }, mount);
    assert.ok(clear);
    await page.waitForFunction(() =>
      [...demo.view.root.querySelectorAll<HTMLImageElement>('.scene .avatar img')].every(
        (i) => i.complete,
      ),
    );
    const gap = await scene.evaluate((el) => {
      const head = el.querySelector('.character-layer.layer-head')!.getBoundingClientRect();
      const sun = el.querySelector('.sun')!.getBoundingClientRect();
      return head.top + head.height * 0.2 - sun.bottom;
    });
    assert.ok(gap >= 0, 'Noon sun clears the fictional hood');
    if (!mount)
      await scene.screenshot({
        path: path.join(root, 'dist/dev/town-' + (mobile ? 'mobile' : 'desktop') + '-rain.png'),
      });
  }
  await page.evaluate(() => demo.view.sky.refresh());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
}

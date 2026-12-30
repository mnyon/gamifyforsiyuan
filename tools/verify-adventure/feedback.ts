import assert from 'node:assert/strict';
import type { AdventureFixture } from './fixture.js';

export async function verifySceneFeedback({ page, shadow }: AdventureFixture) {
  // Scene feedback: progress ambient, reward cheer and rare sky events.
  await page.evaluate(() => demo.view.editingFeedback({ progress: 0.8 }));
  assert.ok(
    await page.evaluate(
      () =>
        Number(
          demo.view.root.querySelector<HTMLElement>('.scene')!.style.getPropertyValue('--approach'),
        ) > 0.7,
    ),
    'pedestal ambient must follow progress',
  );
  await page.evaluate(() => demo.view.rewardFeedback(1, {}));
  assert.ok(
    await page.evaluate(() => demo.view.root.querySelector('.avatar')!.classList.contains('cheer')),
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
}

import { adventureContent } from '../../tests/fixtures/adventure-fixture.js';
import assert from 'node:assert/strict';
import type { AdventureFixture } from './fixture.js';
import path from 'node:path';
import { verifyTown } from '../verify-town.js';
import { verifyDashboard } from '../verify-dashboard.js';

export async function verifyDashboardAndSkills({
  page,
  shadow,
  root,
  mobile,
  verifyTouchTargets,
}: AdventureFixture) {
  await page.waitForFunction(() =>
    [...demo.view.root.querySelectorAll<HTMLImageElement>('.avatar img')].every((i) => i.complete),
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
  assert.equal(await guildPanel.evaluate((panel) => panel.scrollWidth <= panel.clientWidth), true);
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
    await guild.evaluate((button) => button === (button.getRootNode() as ShadowRoot).activeElement),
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
}

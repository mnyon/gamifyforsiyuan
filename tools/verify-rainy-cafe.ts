import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page } from 'playwright-core';

export async function verifyRainyCafe(page: Page, previewDirectory: string): Promise<void> {
  const viewport = page.viewportSize();
  assert.ok(viewport);
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  const open = page.getByRole('button', { name: '试玩雨夜咖啡屋' });
  const guestPicker = page.getByLabel('雨夜来客');
  const scene = room.locator('.story-room-scene');
  const motion = () => scene.evaluate((frame) => frame.getAnimations({ subtree: true }).length);

  try {
    for (const size of ['desktop', 'narrow']) {
      if (size === 'narrow') await page.setViewportSize({ width: 320, height: 720 });
      for (const [guest, file, opening, response, closing] of [
        ['阿栗', 'ali', /这一页读了三遍/, '信要寄给谁？', /地址倒是换了三次/],
        ['鸢尾', 'iris', /刚泡的红茶/, '是橘皮吗？', /糖在碟子底下/],
        ['路岑', 'luchen', /这座桥被我描了两遍/, '还能从哪儿走？', /天黑前过桥/],
      ] as const) {
        const portrait = room.getByRole('img', { name: `${guest}立绘` });
        const talk = room.getByRole('button', { name: `和${guest}聊聊` });
        const characterImages = scene.getByRole('img');
        await guestPicker.selectOption({ label: guest }, { timeout: 3000 });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await open.click({ timeout: 3000 });
        await talk.waitFor({ timeout: 3000 });
        assert.equal(await characterImages.count(), 0, 'The overview has no character image');
        await scene
          .locator('.story-room-background')
          .evaluate((image: HTMLImageElement) => image.decode());
        assert.match(
          (await scene.locator('.story-room-background').getAttribute('src')) ?? '',
          /\/story-rainy-cafe-room\.png$/,
        );
        const rainImage = await scene.evaluate(async (frame) => {
          const background = getComputedStyle(frame, '::before').backgroundImage;
          const url = /^url\("(.*)"\)$/.exec(background)?.[1];
          if (!url) return undefined;
          const image = new Image();
          image.src = url;
          await image.decode();
          return { file: new URL(image.src).pathname.split('/').at(-1), frames: image.width / 320 };
        });
        assert.deepEqual(rainImage, { file: 'story-rainy-cafe-rain.png', frames: 16 });
        assert.equal(await portrait.isVisible(), false);
        assert.equal(await motion(), 2, 'Outdoor rain and glass droplets move independently');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await motion(), 0, 'Reduced motion leaves a static rainy window');
        const screenshot = file === 'ali' ? `rainy-cafe-${size}` : `rainy-cafe-${file}-${size}`;
        await room.screenshot({ path: path.join(previewDirectory, `${screenshot}.png`) });

        await talk.press('Enter');
        await portrait.waitFor({ timeout: 3000 });
        const image = await portrait.evaluate(async (element: HTMLImageElement) => {
          await element.decode();
          return {
            file: new URL(element.src).pathname.split('/').at(-1),
            width: element.naturalWidth,
            rendering: getComputedStyle(element).imageRendering,
          };
        });
        assert.equal(image.file, `story-${file}-illustration.png`);
        assert.ok(image.width >= 320);
        assert.equal(image.rendering, 'auto');
        await room.getByText(guest, { exact: true }).waitFor();
        await room.getByText(opening).waitFor({ timeout: 3000 });
        assert.equal(await characterImages.count(), 1);
        const frame = await scene.boundingBox();
        const art = await portrait.boundingBox();
        assert.ok(frame && art);
        assert.ok(art.x >= frame.x && art.x + art.width <= frame.x + frame.width);
        assert.ok(art.y >= frame.y && Math.abs(art.y + art.height - frame.y - frame.height) < 1);
        await room.screenshot({
          path: path.join(previewDirectory, `${screenshot}-dialogue.png`),
        });

        await room.getByRole('button', { name: '继续', exact: true }).press('Enter');
        await room.getByRole('button', { name: response, exact: true }).press('Enter');
        await room.getByText(closing).waitFor({ timeout: 3000 });
        assert.equal(await portrait.isVisible(), true);
        assert.equal(await room.getByRole('button', { name: '继续', exact: true }).count(), 0);
        await room.getByRole('button', { name: '收起对话' }).press('Enter');
        await talk.waitFor({ timeout: 3000 });
        assert.equal(await characterImages.count(), 0);
        assert.equal(await talk.evaluate((button) => button.matches(':focus')), true);
        await talk.press('Enter');
        await room.getByText(opening).waitFor({ timeout: 3000 });
        await page.keyboard.press('Escape');
        await talk.waitFor({ timeout: 3000 });
        assert.equal(await characterImages.count(), 0);
        assert.equal(await talk.evaluate((button) => button.matches(':focus')), true);
        await room.getByRole('button', { name: '出门' }).click();
        await room.waitFor({ state: 'hidden' });
      }
    }
  } finally {
    await page.emulateMedia({ reducedMotion: null });
    await page.setViewportSize(viewport);
  }
}

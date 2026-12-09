import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { check, resolveConfig } from 'prettier';
import { startStoryEditor } from './story-editor-server.js';
import { readStorySource, storySource } from './story-source.js';

const directory = await mkdtemp(path.join(os.tmpdir(), 'gamify-story-verify-'));
const target = path.join(directory, 'defaultStory.json');
const original = readStorySource().text;
await writeFile(target, original, 'utf8');
try {
  const editor = await startStoryEditor(target);
  try {
    const browser = await chromium.launch({
      channel: process.env.GAMIFY_BROWSER_CHANNEL || 'chrome',
      headless: true,
    });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 925 } });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const status = page.getByRole('status');
      const picker = page.getByLabel('当前对话');
      const room = page.getByRole('dialog', { name: '咖啡屋' });
      const openRoom = page.getByRole('button', { name: '进屋试玩' });
      const leaveRoom = room.getByRole('button', { name: '出门' });
      const regular = room.getByRole('button', { name: '和窗边的常客交谈' });
      const sheep = room.getByRole('button', { name: '和羊女士交谈' });
      const partner = room.getByRole('button', { name: '和旅伴交谈' });
      const save = page.getByRole('button', { name: '保存到源码' });
      await page.goto(editor.url);
      await status.getByText('已载入故事源码。').waitFor();
      await page.locator('#room-art').evaluate((image: HTMLImageElement) => image.decode());
      const stale = await browser.newPage();
      await stale.goto(editor.url);
      await stale.getByText('已载入故事源码。').waitFor();

      await page.getByLabel('新对话编号', { exact: false }).fill('verify-tea');
      await page.getByRole('button', { name: '新建对话' }).click();
      await page.getByLabel('第 1 句台词').fill('茶已经沏好了。');
      await page.getByRole('button', { name: '添加台词' }).click();
      await page.getByLabel('第 2 句台词').fill('你来得正好。');
      await page
        .locator('.item')
        .filter({ hasText: 'line-2' })
        .getByRole('button', { name: '上移' })
        .click();

      await picker.selectOption('cafe-greeting');
      await page.getByRole('button', { name: '添加选项' }).click();
      await page.getByLabel('第 2 个选项文字').fill('喝杯茶');
      await save.click();
      await status.getByText('请填写文字', { exact: false }).waitFor();
      assert.equal(await readFile(target, 'utf8'), original);
      await page.getByLabel('目标对话').last().selectOption('verify-tea');
      const action = page.getByLabel('选项动作').last();
      await action.selectOption('report-tidying');
      await page.getByRole('button', { name: '校验草稿' }).click();
      const invalidReport = status.getByText(/cafe-greeting.*窗边常客.*回报整理后继续/);
      await invalidReport.waitFor();
      await page.getByLabel('第 2 个选项文字').fill('先喝杯茶');
      await save.click();
      await invalidReport.waitFor();
      assert.equal(await readFile(target, 'utf8'), original);
      await page.getByLabel('第 2 个选项文字').fill('喝杯茶');
      await action.selectOption('open-dialogue');
      await page.getByRole('button', { name: '咖啡屋', exact: true }).click();
      await page.getByLabel('左边距 %').first().fill('40');
      await page.getByRole('button', { name: '地图气泡', exact: true }).click();
      const sheepFields = page.getByRole('group', { name: '羊女士' });
      const partnerFields = page.getByRole('group', { name: '旅伴' });
      await sheepFields.getByLabel('现身时的招呼', { exact: false }).fill('我在「{title}」等你。');
      await partnerFields
        .getByLabel('现身时的招呼', { exact: false })
        .fill('在「{title}」会合吧。');
      await page.getByText('试玩地图气泡', { exact: true }).click();
      await page.getByText('我在「雨天读书笔记」等你。').waitFor();
      await page.getByText('在「待整理的书摘」会合吧。').waitFor();
      for (const name of ['查看旅伴', '查看羊女士'])
        await page
          .getByRole('region', { name })
          .getByRole('button', { name: '就从这页开始' })
          .click();
      await openRoom.click();
      await sheep.waitFor();
      await partner.click();
      await room.getByRole('button', { name: '继续' }).click();
      await room.getByRole('button', { name: '我想先坐一会儿' }).click();
      await room.getByText('好。我坐旁边。等你想说的时候再说。').waitFor();
      await regular.click();
      assert.equal(await regular.evaluate((button: HTMLButtonElement) => button.style.left), '40%');
      await room.getByRole('button', { name: '喝杯茶' }).click();
      await room.getByText('你来得正好。').waitFor();
      await room.getByRole('button', { name: '继续' }).click();
      await room.getByText('茶已经沏好了。').waitFor();
      await leaveRoom.click();
      assert.equal(await readFile(target, 'utf8'), original);

      await openRoom.click();
      await regular.click();
      await room.getByRole('button', { name: '再坐一会儿' }).click();
      await room.getByRole('button', { name: '继续' }).click();
      await room.getByRole('button', { name: '那就再等一盏灯' }).click();
      await room.getByText('下次你来', { exact: false }).waitFor();
      await leaveRoom.click();
      await openRoom.click();
      await regular.click();
      await room.getByText('还是坐这儿吗？').waitFor();
      await leaveRoom.click();
      await page.getByLabel('起始状态').selectOption('reported');
      await status.getByText('试玩已从所选状态重新开始。').waitFor();
      await openRoom.click();
      await sheep.click();
      await room.getByText('那一页我记得', { exact: false }).waitFor();
      await leaveRoom.click();

      await page.getByLabel('起始状态').selectOption('partner-reported');
      await openRoom.click();
      await partner.click();
      await room.getByText('刚才路过那一页', { exact: false }).waitFor();
      assert.equal(await sheep.count(), 0);
      await leaveRoom.click();

      await page.getByRole('button', { name: '校验草稿' }).click();
      await status.getByText('草稿通过校验。').waitFor();
      await save.click();
      await status.getByText('已保存到故事源码。').waitFor();
      const published = readStorySource(target).content;
      assert.ok(
        await check(await readFile(target, 'utf8'), {
          ...(await resolveConfig(storySource)),
          parser: 'json',
        }),
      );
      assert.equal(published.cafe.regular.art.x, 40);
      assert.equal(published.sheep.map.nearby, '我在「{title}」等你。');
      assert.equal(published.partner.map.nearby, '在「{title}」会合吧。');
      assert.equal(
        published.dialogues.find(({ id }) => id === 'verify-tea')?.lines[0].text,
        '你来得正好。',
      );
      await stale.getByLabel('第 1 句台词').fill('这份稿子已经过期。');
      await stale.getByRole('button', { name: '保存到源码' }).click();
      await stale.getByText('源码已在别处修改', { exact: false }).waitFor();
      assert.deepEqual(readStorySource(target).content, published);

      await page.reload();
      await picker.selectOption('verify-tea');
      assert.equal(await page.getByLabel('第 1 句台词').inputValue(), '你来得正好。');
      await mkdir('dist/dev', { recursive: true });
      await page.screenshot({ path: 'dist/dev/story-editor-desktop.png' });
      await page.setViewportSize({ width: 390, height: 780 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: 'dist/dev/story-editor-narrow.png', fullPage: true });
      assert.deepEqual(errors, []);
      console.log('Story editor passed (draft, branches, save, conflict, and narrow layout)');
    } finally {
      await browser.close();
    }
  } finally {
    await editor.close();
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}

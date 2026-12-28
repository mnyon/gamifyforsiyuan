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
      const save = page.getByRole('button', { name: '保存到源码' });
      await page.goto(editor.url);
      await status.getByText('已载入故事源码。').waitFor();
      await page.locator('#room-art svg[data-background="cafe-night"]').waitFor();
      const stale = await browser.newPage();
      await stale.goto(editor.url);
      await stale.getByText('已载入故事源码。').waitFor();

      await page.getByLabel('新对话编号', { exact: false }).fill('verify-tea');
      await page.getByRole('button', { name: '新建对话' }).click();
      await page.getByLabel('第 1 句台词').fill('茶已经沏好了。');
      const routes = page.locator('.dialogue-routes');
      const routeSummary = routes.getByText('对话入口与试玩', { exact: true });
      await routeSummary.click();
      await routes.getByText('从当前咖啡屋配置还走不到这段对话。', { exact: false }).waitFor();
      await routeSummary.click();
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
      assert.deepEqual(
        await page
          .getByLabel('选项动作')
          .last()
          .locator('option')
          .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value)),
        ['open-dialogue', 'remember-dialogue'],
      );
      await picker.selectOption('verify-tea');
      await routeSummary.click();
      await routes.getByText('和窗边的常客交谈 → 喝杯茶', { exact: true }).waitFor();
      const sourceDialogue = routes.getByRole('button', { name: 'cafe-greeting', exact: true });
      await sourceDialogue.click();
      assert.equal(await picker.inputValue(), 'cafe-greeting');
      await picker.selectOption('verify-tea');
      await routes.getByRole('button', { name: '从此入口试玩' }).click();
      await regular.click();
      await room.getByRole('button', { name: '喝杯茶' }).click();
      await room.getByText('你来得正好。').waitFor();
      await leaveRoom.click();
      await page.getByRole('button', { name: '咖啡屋', exact: true }).click();
      for (const label of ['室内背景', '角色立绘', '重逢立绘', '窗边常客地图头像']) {
        const options = await page
          .getByLabel(label, { exact: false })
          .locator('option')
          .allTextContents();
        assert.ok(options.some((option) => option.startsWith('代码')));
        assert.ok(options.every((option) => !option.includes('.png')));
      }
      assert.ok(
        (await page.getByLabel('图层图片').locator('option').allTextContents()).includes(
          'story-second-cup.png',
        ),
      );
      await page.getByLabel('左边距 %').first().fill('40');
      await page.getByLabel('清晨').selectOption('cafe-reunion-dusk');
      const noteFields = page.getByRole('group', { name: '协会委托便笺' });
      const noteText = '这张桌子留给完成委托的旅人。';
      await noteFields.getByLabel('便笺正文').fill(noteText);
      await noteFields.getByLabel('左边距 %').fill('65');
      const writingFields = page.getByRole('group', { name: '写作印记' });
      const writingLabel = '今天写完了一页';
      await writingFields.getByLabel('话题按钮文字 1').fill(writingLabel);
      const note = room.getByRole('button', { name: '读桌上的便笺' });
      const writingTopic = room.getByRole('button', { name: writingLabel });
      await openRoom.click();
      assert.equal(await note.count(), 0);
      await regular.click();
      assert.equal(await writingTopic.count(), 0);
      await leaveRoom.click();
      const completedCommission = page.getByRole('checkbox', { name: '写作委托' });
      await completedCommission.check();
      await openRoom.click();
      await note.focus();
      await note.press('Enter');
      await room.getByText(noteText).waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await room.getByText(noteText).count(), 0);
      assert.equal(await note.evaluate((control) => control.matches(':focus')), true);
      await regular.click();
      assert.equal(await room.getByRole('button', { name: '有件事办完了' }).count(), 0);
      await writingTopic.click();
      await room.getByText('又多写了一点啊。那一页先夹好吧。').waitFor();
      await room.getByRole('button', { name: '继续' }).click();
      await room.getByRole('button', { name: '返回交谈' }).click();
      assert.equal(await writingTopic.evaluate((control) => control.matches(':focus')), true);
      await leaveRoom.click();
      await completedCommission.uncheck();
      await page.getByRole('button', { name: '对话', exact: true }).click();
      await picker.selectOption('guild-writing-by-the-window');
      await routeSummary.click();
      await routes.getByText('刚到咖啡屋 · 写作印记').waitFor();
      await routes.getByRole('button', { name: '从此入口试玩' }).click();
      await regular.click();
      await writingTopic.click();
      await room.getByText('又多写了一点啊。那一页先夹好吧。').waitFor();
      await leaveRoom.click();
      assert.equal(await completedCommission.isChecked(), true);
      await completedCommission.uncheck();
      await page.getByRole('button', { name: '地图气泡', exact: true }).click();
      const mapLine = '我在「{title}」旁翻到一页旧笔记。';
      const mapText = page.getByLabel('地图邀约招呼', { exact: false });
      await mapText.fill(mapLine);

      const preset = page.getByLabel('起始状态');
      assert.deepEqual(
        await preset
          .locator('option')
          .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value)),
        ['fresh', 'reunion'],
      );
      await openRoom.click();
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
      await room.getByText('下次见面', { exact: false }).waitFor();
      await leaveRoom.click();
      await openRoom.click();
      await regular.click();
      await room.getByText('还是坐这儿吗？').waitFor();
      await leaveRoom.click();
      await page.getByRole('button', { name: '重置试玩进展' }).click();
      await status.getByText('试玩已从所选状态重新开始。').waitFor();
      await openRoom.click();
      await regular.click();
      await room.getByRole('button', { name: '再坐一会儿' }).waitFor();
      await leaveRoom.click();

      await preset.selectOption('reunion');
      await openRoom.click();
      await regular.click();
      await room.getByText('还是坐这儿吗？').waitFor();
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
      assert.equal(published.cafe.guildNote?.text, noteText);
      assert.equal(published.cafe.guildNote?.x, 65);
      assert.equal(published.cafe.guildTopics?.write?.[0]?.label, writingLabel);
      assert.equal(published.cafe.reunionByPeriod?.dawn, 'cafe-reunion-dusk');
      assert.equal(published.cafe.firstMapReadingLine, mapLine);
      assert.equal(
        published.dialogues.find(({ id }) => id === 'verify-tea')?.lines[0].text,
        '你来得正好。',
      );
      await stale.getByLabel('第 1 句台词').fill('这份稿子已经过期。');
      await stale.getByRole('button', { name: '保存到源码' }).click();
      await stale.getByText('源码已在别处修改', { exact: false }).waitFor();
      assert.deepEqual(readStorySource(target).content, published);
      const downloadPromise = stale.waitForEvent('download');
      await stale.getByRole('button', { name: '下载草稿' }).click();
      const download = await downloadPromise;
      assert.equal(download.suggestedFilename(), 'story-draft.json');
      const exported = JSON.parse(
        await readFile(await download.path(), 'utf8'),
      ) as typeof published;
      assert.equal(
        exported.dialogues.find(({ id }) => id === 'cafe-greeting')?.lines[0].text,
        '这份稿子已经过期。',
      );
      assert.deepEqual(readStorySource(target).content, published);

      await page.reload();
      await page.getByRole('button', { name: '地图气泡', exact: true }).click();
      assert.equal(await mapText.inputValue(), mapLine);
      await page.getByRole('button', { name: '对话', exact: true }).click();
      await picker.selectOption('verify-tea');
      assert.equal(await page.getByLabel('第 1 句台词').inputValue(), '你来得正好。');
      await mkdir('dist/dev', { recursive: true });
      await page.screenshot({ path: 'dist/dev/story-editor-desktop.png' });
      await page.setViewportSize({ width: 390, height: 780 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: 'dist/dev/story-editor-narrow.png', fullPage: true });
      assert.deepEqual(errors, []);
      console.log(
        'Story editor passed (dialogue routes, café playtest, map copy, draft export, save, conflict, and narrow layout)',
      );
    } finally {
      await browser.close();
    }
  } finally {
    await editor.close();
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}

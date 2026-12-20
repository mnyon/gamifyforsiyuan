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
      await page.getByLabel('左边距 %').first().fill('40');
      await page.getByLabel('清晨').selectOption('cafe-reunion-dusk');
      const noteFields = page.getByRole('group', { name: '协会委托便笺' });
      const noteText = '这张桌子留给完成委托的旅人。';
      await noteFields.getByLabel('便笺正文').fill(noteText);
      await noteFields.getByLabel('左边距 %').fill('65');
      const todoFields = page.getByRole('group', { name: '待办印记' });
      const todoLabel = '今天手边的事办完了';
      await todoFields.getByLabel('话题按钮文字 1').fill(todoLabel);
      const note = room.getByRole('button', { name: '读桌上的便笺' });
      const todoTopic = room.getByRole('button', { name: todoLabel });
      await openRoom.click();
      assert.equal(await note.count(), 0);
      await partner.click();
      assert.equal(await todoTopic.count(), 0);
      await leaveRoom.click();
      const completedCommission = page.getByRole('checkbox', { name: '待办委托' });
      await completedCommission.check();
      await openRoom.click();
      await note.focus();
      await note.press('Enter');
      await room.getByText(noteText).waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await room.getByText(noteText).count(), 0);
      assert.equal(await note.evaluate((control) => control.matches(':focus')), true);
      await regular.click();
      assert.equal(await room.getByRole('button', { name: '今天又写了一点' }).count(), 0);
      await partner.click();
      await todoTopic.click();
      await room.getByText('办完一件就能放下一件。来，炉边还暖着。').waitFor();
      await room.getByRole('button', { name: '返回交谈' }).click();
      assert.equal(await todoTopic.evaluate((control) => control.matches(':focus')), true);
      await leaveRoom.click();
      await completedCommission.uncheck();
      await page.getByRole('button', { name: '对话', exact: true }).click();
      await picker.selectOption('guild-todo-by-the-stove');
      await routeSummary.click();
      await routes.getByText('刚到咖啡屋 · 待办印记').waitFor();
      await routes.getByRole('button', { name: '从此入口试玩' }).click();
      await partner.click();
      await todoTopic.click();
      await room.getByText('办完一件就能放下一件。来，炉边还暖着。').waitFor();
      await leaveRoom.click();
      assert.equal(await completedCommission.isChecked(), true);
      await completedCommission.uncheck();
      await page.getByRole('button', { name: '咖啡屋', exact: true }).click();
      const partnerScene = page.getByRole('group', { name: '旅伴' });
      await partnerScene.getByLabel('显示名称（可留空）').fill('炉边旅伴');
      await partnerScene
        .getByLabel('阅读模式对话半身立绘')
        .selectOption('asset:story-partner-looking.png', { timeout: 3000 });
      await partnerScene.getByLabel('选定起点前的屋内招呼').selectOption('verify-tea');
      await openRoom.click();
      await partner.click();
      await room.getByText('你来得正好。').waitFor();
      assert.equal(await room.locator('.story-speaker').textContent(), '炉边旅伴');
      await leaveRoom.click();
      await page.getByRole('button', { name: '地图气泡', exact: true }).click();
      const sheepFields = page.getByRole('group', { name: '羊女士' });
      const partnerFields = page.getByRole('group', { name: '旅伴' });
      await sheepFields.getByLabel('现身时的招呼', { exact: false }).fill('我在「{title}」等你。');
      await partnerFields
        .getByLabel('现身时的招呼', { exact: false })
        .fill('在「{title}」会合吧。');
      const agreement = '在笔记开头留一句下次从哪继续。';
      await partnerFields.getByLabel('笔记约定（可留空）').fill(agreement);
      const revisitCopy = '走过「{title}」时，我记起我们留过一句话。';
      await partnerFields.getByLabel('重访起点时的台词').first().fill(revisitCopy);
      const revisit = page.getByText('重访「待整理的书摘」的旧约定', { exact: true });
      const followUp = partnerFields.getByRole('group', { name: '后续约定 1' });
      const followUpAgreement = '把今天还想追问的一个问题留下来。';
      await followUp.getByLabel('约定内容').fill(followUpAgreement);
      await page.getByText('试玩地图气泡', { exact: true }).click();
      await page.getByText('我在「雨天读书笔记」等你。').waitFor();
      await page.getByText('在「待整理的书摘」会合吧。').waitFor();
      const partnerPreview = page.getByRole('region', { name: '查看旅伴' });
      await partnerPreview.getByText('炉边旅伴').waitFor();
      await partnerPreview.getByText(agreement).waitFor();
      for (const name of ['查看旅伴', '查看羊女士'])
        await page
          .getByRole('region', { name })
          .getByRole('button', { name: '就从这页开始' })
          .click();
      await partnerPreview.getByText('起点笔记「待整理的书摘」').waitFor();
      await partnerPreview.getByText(agreement).waitFor();
      assert.equal(await revisit.count(), 0);
      await openRoom.click();
      await sheep.waitFor();
      await partner.click();
      await room.getByText(agreement).waitFor();
      await room.getByRole('button', { name: '继续' }).click();
      await room.getByRole('button', { name: '我想先坐一会儿' }).click();
      await room.getByText('好。我坐旁边。等你想说的时候再说。').waitFor();
      await room.getByText(agreement).waitFor();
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
      await page.getByLabel('起始状态').selectOption('reported');
      await status.getByText('试玩已从所选状态重新开始。').waitFor();
      await openRoom.click();
      await sheep.click();
      await room.getByText('那一页我记得', { exact: false }).waitFor();
      await leaveRoom.click();

      await page.getByLabel('起始状态').selectOption('partner-reported');
      await partnerPreview.getByText('新约定').waitFor();
      await partnerPreview.getByText(followUpAgreement).waitFor();
      await revisit.click();
      await page.getByText('走过「待整理的书摘」时，我记起我们留过一句话。').waitFor();
      await openRoom.click();
      await partner.click();
      await room.getByText('上次那一页，我还记得。', { exact: false }).waitFor();
      await room.getByRole('button', { name: '今天就在这里坐坐' }).click();
      await room.getByText('好。我把杯子往里挪一点，给你腾个地方。').waitFor();
      await leaveRoom.click();
      await openRoom.click();
      await partner.click();
      await room.getByRole('button', { name: '我想再一起走一段' }).click();
      await room.getByText('找我头像旁的「新约定」', { exact: false }).waitFor();
      await sheep.click();
      await room.getByText('我在叠餐巾。', { exact: false }).waitFor();
      await leaveRoom.click();
      await partnerPreview.getByRole('button', { name: '就从这页开始' }).click();
      await openRoom.click();
      await partner.click();
      await room.getByRole('button', { name: '我压缩好了' }).click();
      await room.getByText('句子短一点，路也会清楚一点。', { exact: false }).waitFor();
      await leaveRoom.click();
      await partnerPreview.getByText('那段已经收紧了。', { exact: false }).waitFor();

      await page.getByRole('button', { name: '对话', exact: true }).click();
      await page.getByLabel('新对话编号', { exact: false }).fill('verify-sheep-subtitle');
      await page.getByRole('button', { name: '新建对话' }).click();
      const sheepPrompt = '那几句已经有自己的小标题了吗？';
      await page.getByLabel('第 1 句台词').fill(sheepPrompt);
      await page.getByRole('button', { name: '添加选项' }).click();
      await page.getByLabel('第 1 个选项文字').fill('我给它加了标题');
      await page.getByLabel('选项动作').selectOption('report-tidying');
      await page.getByLabel('目标对话').selectOption('visitor-hears-report');
      await page.getByRole('button', { name: '地图气泡', exact: true }).click();
      await sheepFields.getByRole('button', { name: '添加后续约定' }).click();
      const sheepFollowUp = sheepFields.getByRole('group', { name: '后续约定 1' });
      const details = [
        ['约定编号', 'verify-subtitle'],
        ['再次相遇的招呼', '从「{title}」挑一段吧。'],
        ['约定内容', '给挑中的一段添一个小标题。'],
        ['再次选定起点后的回应', '这一段值得有自己的标题。'],
        ['回看这次约定时的招呼', '还记得要给这一段添标题吗？'],
        ['完成后回看时的招呼', '现在一眼就能找到这一段了。'],
      ];
      for (const [field, value] of details)
        await sheepFollowUp.getByLabel(field, { exact: field !== '再次相遇的招呼' }).fill(value);
      await sheepFollowUp.getByLabel('可再次赴约时的屋内招呼').selectOption('visitor-by-the-table');
      await sheepFollowUp
        .getByLabel('选定新起点后的屋内对话')
        .selectOption('verify-sheep-subtitle');
      await sheepFollowUp
        .getByLabel('回报此次约定后的屋内招呼')
        .selectOption('visitor-remembers-report');

      const preset = page.getByLabel('起始状态');
      const sheepPreview = page.getByRole('region', { name: '查看羊女士' });
      await page.getByRole('button', { name: '对话', exact: true }).click();
      await picker.selectOption('verify-sheep-subtitle');
      await routeSummary.click();
      await routes.getByText('羊女士 · 第 2 轮 · 已选起点').waitFor();
      await routes.getByRole('button', { name: '从此入口试玩' }).click();
      await sheep.click();
      await room.getByText(sheepPrompt).waitFor();
      await leaveRoom.click();
      await preset.selectOption({ label: '羊女士 · 第 2 轮 · 待选起点' });
      await sheepPreview.getByText('新约定').waitFor();
      await sheepPreview.getByText('给挑中的一段添一个小标题。').waitFor();
      await preset.selectOption({ label: '羊女士 · 第 2 轮 · 已选起点' });
      await sheepPreview.getByText('还记得要给这一段添标题吗？').waitFor();
      await openRoom.click();
      await sheep.click();
      await room.getByText(sheepPrompt).waitFor();
      await room.getByRole('button', { name: '我给它加了标题' }).click();
      await room.getByText('理出来了呀。', { exact: false }).waitFor();
      await leaveRoom.click();
      await sheepPreview.getByText('现在一眼就能找到这一段了。').waitFor();
      await preset.selectOption({ label: '羊女士 · 第 2 轮 · 已回报' });
      await sheepPreview.getByText('现在一眼就能找到这一段了。').waitFor();
      await openRoom.click();
      await sheep.click();
      await room.getByText('那一页我记得', { exact: false }).waitFor();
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
      assert.equal(published.cafe.guildTopics?.todo?.[0]?.label, todoLabel);
      assert.equal(published.cafe.reunionByPeriod?.dawn, 'cafe-reunion-dusk');
      assert.equal(published.sheep.map.nearby, '我在「{title}」等你。');
      assert.equal(published.sheep.followUps?.[0].dialogues.invited, 'verify-sheep-subtitle');
      assert.equal(published.partner.map.nearby, '在「{title}」会合吧。');
      assert.equal(published.partner.map.agreement, agreement);
      assert.equal(published.partner.map.revisit, revisitCopy);
      assert.equal(published.partner.followUps?.[0].map.agreement, followUpAgreement);
      assert.equal(published.partner.guest.name, '炉边旅伴');
      assert.equal(published.partner.guest.dialoguePortrait, 'story-partner-looking.png');
      assert.equal(published.partner.dialogues.beforeStartingPage, 'verify-tea');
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
      await picker.selectOption('verify-tea');
      assert.equal(await page.getByLabel('第 1 句台词').inputValue(), '你来得正好。');
      await mkdir('dist/dev', { recursive: true });
      await page.screenshot({ path: 'dist/dev/story-editor-desktop.png' });
      await page.setViewportSize({ width: 390, height: 780 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: 'dist/dev/story-editor-narrow.png', fullPage: true });
      assert.deepEqual(errors, []);
      console.log(
        'Story editor passed (routes, staged playtest, draft export, save, conflict, and narrow layout)',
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

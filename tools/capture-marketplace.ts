/** Captures the marketplace walkthrough using the adventure browser fixture. */
import path from 'node:path';
import type { Page } from 'playwright-core';
import { drawGuildRound } from '../src/features/task/application/guildRound.js';
import type { GuildSnapshot } from '../src/features/task/presentation/GuildPanel.js';

const note = { id: '20261218090000-demo123', title: '河岸散步' };
const original = '出门时忘了带伞。雨倒是早停了，岸边的石阶还有点滑，我绕着旧桥走了一圈。';
const draft = '过了石桥，芦苇后有一片浅水。风停了，水纹还在走。';
const ending = '我记下这条小径，等下次天晴再来。';
const hood = '本影兜帽';
const still = { animations: 'disabled', scale: 'css' } as const;

export async function captureMarketplace(page: Page, root: string) {
  const save = (name: string) => path.join(root, 'images', name + '.png');
  const shadow = page.locator('#gamify-for-siyuan-view');
  const guild = shadow.getByRole('region', { name: '任务委托' });
  await page.setViewportSize({ width: 1024, height: 610 });
  await prepareEditor(page);
  await showGuild(page, false);
  await shadow.getByRole('button', { name: '冒险家协会' }).click();
  const progress = guild.getByText(/24\s*\/\s*40\s*字/);
  await progress.waitFor();
  const offer = await guild.locator('.guild-offer').screenshot({ ...still, scale: 'device' });
  await page.mouse.move(0, 0);
  await page.screenshot({ path: save('guild-commission'), ...still });
  await captureCover(page, path.join(root, 'preview.png'), offer);

  await page.locator('.showcase-draft').evaluate((element, end) => element.append(end), ending);
  await showGuild(page, true);
  await guild.getByRole('button', { name: '抽取今日委托' }).waitFor();
  await guild.getByText('近期已完成的委托', { exact: true }).click();
  await page.mouse.move(0, 0);
  await guild.screenshot({ path: save('guild-completed'), ...still });
  await guild.getByRole('button', { name: '返回' }).click();

  await showReward(page, save('habitica-reward'));
  await shadow.locator('.toast').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1120, height: 950 });
  const card = shadow.locator('.card');
  await page.mouse.move(0, 0);
  await readyArtwork(page);
  await card.screenshot({ path: save('companion-skills'), ...still });

  await shadow.locator('.shop-entry').click();
  const product = shadow.locator('.product').filter({ hasText: hood });
  await product.waitFor();
  await readyArtwork(page);
  await card.screenshot({ path: save('gear-shop'), ...still });
  await product.click();
  await shadow.getByRole('button', { name: '确认购买', exact: true }).click();
  await shadow.locator('.adventure-sheet').waitFor({ state: 'hidden' });
  await shadow.locator('.adventure-shop .back').click();
  await shadow.locator('.bag-entry').click();
  await shadow.getByRole('button', { name: '装备', exact: true }).click();
  const slot = shadow.getByRole('button', { name: new RegExp(hood) });
  await slot.click();
  await shadow.locator('.bag-detail .primary').click();
  await shadow.getByRole('button', { name: '确认穿戴', exact: true }).click();
  await shadow.getByRole('button', { name: new RegExp(`${hood}.*已装备`) }).waitFor();
  await page.mouse.move(0, 0);
  await readyArtwork(page);
  await card.screenshot({ path: save('gear-backpack'), ...still });

  await shadow.locator('.adventure-bag .back').click();
  await shadow.locator('.shop-entry').click();
  await shadow.locator('.product').filter({ hasText: '魔法宝箱' }).click();
  await shadow.getByRole('button', { name: '购买并开启', exact: true }).click();
  await shadow.locator('.opening .primary').click();
  await shadow.getByRole('heading', { name: '水晶新月法杖' }).waitFor();
  await page.mouse.move(0, 0);
  await readyArtwork(page);
  await shadow.locator('.adventure-overlay .sheet').screenshot({
    path: save('magic-chest'),
    ...still,
  });
}

async function prepareEditor(page: Page) {
  await page.addStyleTag({
    content: `
      .showcase-editor { position: absolute; inset: 12px; border: 1px solid #373541;
        border-radius: 12px; background: #1e1d25; }
      .showcase-tabs { padding: 10px 22px; border-bottom: 1px solid #373541;
        background: #252430; border-radius: 12px 12px 0 0; color: #c7c3d5; }
      .showcase-note { max-width: 48%; padding: 34px 42px; color: #e4e1e9; }
      .showcase-note h1 { margin: 14px 0 30px; font-size: 32px; line-height: 1.35; }
      .showcase-note p { margin: 0 0 20px; line-height: 1.85; font-size: 17px; }
      .showcase-note small { color: #a8a2bc; }
      .showcase-draft[contenteditable] { outline: none; }
      .showcase-editor footer { position: absolute; left: 22px; bottom: 12px; color: #a8a2bc; }
    `,
  });
  await page.evaluate(
    ({ note, original, draft }) => {
      const originalAside = document.querySelector('aside');
      originalAside?.nextElementSibling?.remove();
      originalAside?.remove();
      const host = demo.view.host;
      const editor = document.createElement('div');
      editor.className = 'showcase-editor';
      editor.innerHTML = `
        <div class="showcase-tabs">${note.title}</div>
        <main class="showcase-note">
          <small>我的笔记 / 随手记</small>
          <h1>${note.title}</h1>
          <div class="protyle-wysiwyg">
            <p>${original}</p>
            <p class="showcase-draft" contenteditable="true" data-node-id="${note.id}">${draft}</p>
          </div>
        </main>
        <footer>思源笔记 · 演示笔记</footer>`;
      host.before(editor);
      demo.view.card.style.cssText =
        'right:36px;top:68px;bottom:auto;max-height:calc(100dvh - 98px)';
    },
    { note, original, draft },
  );
}

async function showGuild(page: Page, completed: boolean) {
  const day = '2026-12-18';
  const time = Date.UTC(2026, 11, 18, 9);
  const round = drawGuildRound('marketplace-commission', day, () => 0, {
    candidates: [{ type: 'write', difficulty: 'light', count: 40, age: 0, page: note }],
    local: true,
  });
  const snapshot: GuildSnapshot = {
    day,
    enabled: true,
    busy: false,
    localOnly: true,
    ...(completed
      ? { history: [{ type: 'write' }], completedTypes: ['write'] }
      : {
          round,
          run: {
            id: 'marketplace-writing',
            definitionId: round.offerIds[0]!,
            accountId: null,
            objective: {
              kind: 'page-text-delta',
              pageId: note.id,
              direction: 'increase',
              count: 40,
              baseline: original.length,
              value: draft.length,
            },
            startedAt: time,
            observedAt: time,
            editEventIds: [],
            rewards: [],
          },
        }),
  };
  await page.evaluate(
    (guild) => demo.view.update({ state: demo.state, adventure: { guild } }),
    snapshot,
  );
}

async function captureCover(page: Page, output: string, offer: Buffer) {
  const cover = await page.context().newPage();
  try {
    await cover.setViewportSize({ width: 1024, height: 768 });
    await cover.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
      body { margin: 0; background: #1c1925; color: #f1edf7; text-align: center;
        font-family: 'Segoe UI', 'Microsoft YaHei UI', sans-serif; }
      main { display: grid; align-content: center; justify-items: center; height: 100vh; gap: 42px; }
      h1 { margin: 0; font-size: 48px; font-weight: 650; }
      img { display: block; width: 780px; max-height: 500px; object-fit: contain; }
      </style><main><h1>Gamify for SiYuan</h1>
      <img alt="进行中的续写委托" src="data:image/png;base64,${offer.toString('base64')}"></main></html>`);
    await cover.locator('img').evaluate((image: HTMLImageElement) => image.decode());
    await cover.screenshot({ path: output, ...still });
  } finally {
    await cover.close();
  }
}

async function showReward(page: Page, output: string) {
  await page.evaluate(() => {
    const { view, state, user, content, shops } = demo;
    user.stats.gp += 0.12;
    view.update({ state, user, adventure: { content, shops } });
  });
  await readyArtwork(page);
  await page.evaluate(() => {
    const paragraph = document.querySelector<HTMLElement>('.showcase-draft')!;
    paragraph.focus();
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    range.collapse(false);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    demo.view.rewardFeedback(0.12, { blockId: paragraph.dataset.nodeId, caret: true });
  });
  await page.getByText('+0.12 金币').waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: output, caret: 'initial', scale: still.scale });
}

async function readyArtwork(page: Page) {
  await page.waitForFunction(() =>
    [...demo.view.root.querySelectorAll<HTMLImageElement>('img')]
      .filter(
        (image) => image.getBoundingClientRect().width && image.getBoundingClientRect().height,
      )
      .every((image) => image.complete && image.naturalWidth > 0),
  );
}

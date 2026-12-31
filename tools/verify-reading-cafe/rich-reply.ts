import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { openHabiticaPanel, type CafeFixture, type ReadingCafeWindow } from './fixture.js';

interface AiState {
  calls: { reply: number; test: number; quota: number };
  config: { baseUrl: string; model: string; apiKey: string };
  lastTurn: {
    moment: string;
    action: string;
    draft: string;
  } | null;
  lastTest: { baseUrl: string; model: string; apiKey: string } | null;
}

function cafeAiState(page: Page): Promise<AiState> {
  return page.evaluate(() => (window as unknown as ReadingCafeWindow).__cafeAiState() as AiState);
}

async function openSettings(page: Page) {
  const settings = page.locator('.settings');
  const toggle = page.getByRole('button', { name: '连接设置' });
  if (!(await settings.isVisible())) await toggle.click();
  await settings.waitFor();
  return { settings, toggle };
}

async function expectRichRepliesEnabled(page: Page): Promise<void> {
  const { settings, toggle } = await openSettings(page);
  const rich = settings.getByLabel('请她用更丰富的话回应（实验）');
  assert.equal(await rich.isChecked(), true);
  await page.waitForFunction(
    () =>
      (window as unknown as ReadingCafeWindow).__gamifyCafe.summary().preferences
        .richReplyEnabled === true,
  );
  assert.equal(await settings.locator('.cafe-ai-settings .form-status').innerText(), '');
  await toggle.click();
  assert.equal(await settings.isVisible(), false);
}

async function disableRichReplies(page: Page): Promise<void> {
  const { settings, toggle } = await openSettings(page);
  const rich = settings.getByLabel('请她用更丰富的话回应（实验）');
  assert.equal(await rich.isChecked(), true);
  await rich.uncheck();
  await page.waitForFunction(
    () =>
      (window as unknown as ReadingCafeWindow).__gamifyCafe.summary().preferences
        .richReplyEnabled === false,
  );
  await settings
    .locator('.cafe-ai-settings .form-status')
    .getByText('API 已配置；请在下方开启「请她用更丰富的话回应（实验）」。')
    .waitFor();
  await toggle.click();
  assert.equal(await settings.isVisible(), false);
}

export async function verifyRichReplyApi(fixture: CafeFixture): Promise<void> {
  const { page, room, echo, remount, setPresence, presence, summary } = fixture;
  await remount('verify-reading-cafe-rich-api');
  await openHabiticaPanel(page);
  const { settings, toggle } = await openSettings(page);
  const api = settings.locator('.cafe-ai-settings');
  await api.waitFor();
  assert.equal(
    await settings.evaluate((form) => {
      const habitica = form.querySelector('.primary');
      const ai = form.querySelector('.cafe-ai-settings');
      const cafe = form.querySelector('.cafe-settings');
      return Boolean(
        habitica &&
        ai &&
        cafe &&
        (habitica.compareDocumentPosition(ai) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
        (ai.compareDocumentPosition(cafe) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      );
    }),
    true,
  );
  const baseUrl = api.getByLabel('Base URL');
  const model = api.getByLabel('模型名称');
  const apiKey = api.getByLabel('API Key');
  const status = api.locator('.form-status');
  const save = api.getByRole('button', { name: '保存配置' });
  const test = api.getByRole('button', { name: '测试连接' });
  await baseUrl.fill('ftp://invalid');
  await model.fill('verify-model');
  await apiKey.fill('reject-key');
  await save.click();
  await status.getByText('Base URL 需要以 http:// 或 https:// 开头。').waitFor();
  assert.equal(await baseUrl.getAttribute('aria-invalid'), 'true');

  await baseUrl.fill('https://example.test/v1');
  await test.click();
  await status.getByText('接口返回 HTTP 401。').waitFor();
  let state = await cafeAiState(page);
  assert.equal(state.calls.test, 1);
  assert.equal(state.config.baseUrl, '');
  assert.equal(state.lastTest?.apiKey, 'reject-key');

  await apiKey.fill('secret-test-key');
  await test.click();
  await status.getByText('连接成功。').waitFor();
  state = await cafeAiState(page);
  assert.equal(state.calls.test, 2);
  assert.equal(state.config.apiKey, '');
  assert.equal(await apiKey.getAttribute('type'), 'password');
  assert.equal((await settings.innerText()).includes('secret-test-key'), false);

  await save.click();
  await status.getByText(/已保存，将随思源工作空间同步/).waitFor();
  state = await cafeAiState(page);
  assert.deepEqual(state.config, {
    baseUrl: 'https://example.test/v1',
    model: 'verify-model',
    apiKey: 'secret-test-key',
  });
  assert.equal((await summary()).preferences.richReplyEnabled, true);
  await toggle.click();

  await remount('verify-reading-cafe-rich-off');
  await openHabiticaPanel(page);
  await disableRichReplies(page);
  await setPresence(presence());
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText(/你也喜欢靠窗坐吗/).waitFor();
  assert.equal((await cafeAiState(page)).calls.reply, 0);
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-rich-on');
  await openHabiticaPanel(page);
  await expectRichRepliesEnabled(page);
  await page.evaluate(() => {
    const api = window as unknown as ReadingCafeWindow;
    api.__deferCafeAiReply(true);
    api.__setCafeAiReply('雨声让我想起你写下的那一行。', 'shy-blush');
  });
  await setPresence(presence());
  const replyCallsBefore = (await cafeAiState(page)).calls.reply;
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const localVoice = echo.locator('.cafe-echo-girl');
  await localVoice.getByText(/你也喜欢靠窗坐吗/).waitFor();
  const localDraft = await localVoice.locator('p').innerText();
  await page.waitForFunction(
    (before) => (window as unknown as ReadingCafeWindow).__cafeAiState().calls.reply > before,
    replyCallsBefore,
  );
  assert.equal(await echo.getByText('雨声让我想起你写下的那一行。').count(), 0);
  assert.equal((await summary()).traces, 0);
  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__releaseCafeAiReply());
  await echo.getByText('雨声让我想起你写下的那一行。').waitFor();
  await echo.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  assert.equal(
    await room.getByRole('img', { name: '少女立绘' }).getAttribute('data-expression'),
    'shy-blush',
  );
  state = await cafeAiState(page);
  assert.equal(state.calls.reply, 1);
  assert.equal(state.calls.quota, 1);
  assert.equal(state.lastTurn?.moment, 'first-visit');
  assert.equal(state.lastTurn?.action, '她抬头看见了你，把杯子往旁边挪了挪。');
  assert.equal(state.lastTurn?.draft, localDraft);
  assert.equal(await echo.getByText(localDraft).count(), 0);
  await room.getByRole('button', { name: '出门' }).click();

  await remount('verify-reading-cafe-rich-failure');
  await openHabiticaPanel(page);
  await expectRichRepliesEnabled(page);
  await page.evaluate(() => {
    const api = window as unknown as ReadingCafeWindow;
    api.__setCafeAiFailure({ kind: 'http', status: 503 });
  });
  await setPresence(presence());
  const failedBefore = (await cafeAiState(page)).calls.reply;
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await echo.getByText(/你也喜欢靠窗坐吗/).waitFor();
  await page.waitForFunction(
    (before) => (window as unknown as ReadingCafeWindow).__cafeAiState().calls.reply > before,
    failedBefore,
  );
  assert.equal(await echo.getByText('雨声让我想起你写下的那一行。').count(), 0);
  assert.equal(await room.locator('.cafe-conversation-status').innerText(), '');
  await room.getByRole('button', { name: '出门' }).click();
  await page.evaluate(() => (window as unknown as ReadingCafeWindow).__setCafeAiFailure(null));
  await setPresence(null);
}

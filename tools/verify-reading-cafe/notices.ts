import assert from 'node:assert/strict';
import path from 'node:path';
import {
  type CafeFixture,
  type ReadingCafeWindow,
  openHabiticaPanel,
  verifyGirlPortrait,
} from './fixture.js';

export async function verifyUnreadNotice({
  page,
  previewDirectory,
  room,
  setPresence,
  remount,
  presence,
}: CafeFixture): Promise<void> {
  // A real browser edit lights the lamp; opening her corner reads it once.
  await remount('verify-reading-cafe-notice');
  await setPresence(presence());
  const closeCard = page.getByRole('button', { name: '收起卡片' });
  await closeCard.click();
  await page.evaluate(() => {
    const editor = document.createElement('div');
    editor.id = 'notice-test-editor';
    editor.className = 'protyle-wysiwyg';
    editor.contentEditable = 'true';
    const block = document.createElement('div');
    block.dataset.nodeId = '20260101000000-0000001';
    block.textContent = '下雨了';
    editor.append(block);
    document.body.append(editor);
    editor.focus();
  });
  await page.keyboard.press('End');
  await page.keyboard.insertText('今天读到了新的内容'.repeat(14));
  const noticeLamp = page.getByRole('button', { name: '她有事想说' });
  await noticeLamp.waitFor();
  assert.equal(
    await noticeLamp.evaluate((node) => node.classList.contains('story-lamp--notice')),
    true,
  );
  assert.ok(
    Number(
      await noticeLamp
        .locator('.story-lamp__glow')
        .evaluate((node) => getComputedStyle(node).opacity),
    ) > 0.5,
  );
  await page.screenshot({ path: path.join(previewDirectory, 'story-lamp-notice.png') });
  await openHabiticaPanel(page);
  assert.equal(await page.locator('.story-lamp').isVisible(), false);
  const cafeEntry = page.getByRole('button', { name: /去咖啡屋.*她有话想说/ });
  await cafeEntry.screenshot({ path: path.join(previewDirectory, 'cafe-entry-notice.png') });
  await closeCard.click();
  await noticeLamp.click();
  await room.getByText('刚才那一页又长了一截。我的咖啡还没凉呢。').waitFor();
  assert.equal(
    await room.locator('.cafe-echo-girl').first().textContent(),
    '刚才那一页又长了一截。我的咖啡还没凉呢。',
  );
  await room.getByRole('button', { name: '出门' }).click();
  await page.getByRole('button', { name: '进入咖啡屋' }).waitFor();
  assert.equal(
    await page
      .locator('.cafe-entry')
      .evaluate((node) => node.classList.contains('cafe-entry--notice')),
    false,
  );
  assert.equal(await page.getByRole('button', { name: '她有事想说' }).count(), 0);
  await openHabiticaPanel(page);
  assert.equal(await cafeEntry.count(), 0);
  assert.equal(await page.getByRole('button', { name: /去咖啡屋.*窗边留了座/ }).isVisible(), true);
  await page.locator('#notice-test-editor').evaluate((editor) => editor.remove());
}

export async function verifyLiveNotice({ page, room, book, remount }: CafeFixture): Promise<void> {
  // A live notice appends to the open echo stream.
  await remount('verify-reading-cafe-notice-live');
  const liveEcho = room.locator('.cafe-echo');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await liveEcho.getByText('她抬头看见了你，把杯子往旁边挪了挪。').waitFor();
  await book.click();
  const delivered = await page.evaluate(() =>
    (window as unknown as ReadingCafeWindow).__deliverCafeNotice(
      '你把刚才那一段改了又改。我都看见了。',
    ),
  );
  assert.equal(delivered, true);
  assert.ok(await room.locator('.window-journal').isVisible());
  await book.click();
  assert.equal(await liveEcho.locator('.cafe-echo-girl').count(), 1);
  assert.equal(await liveEcho.locator('.cafe-echo-action').count(), 0);
  await liveEcho.getByText('你把刚才那一段改了又改。我都看见了。').waitFor();
  await verifyGirlPortrait(room);
  await room.getByRole('button', { name: '出门' }).click();
}

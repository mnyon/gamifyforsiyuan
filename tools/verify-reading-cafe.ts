import assert from 'node:assert/strict';
import path from 'node:path';
import type { Page } from 'playwright-core';
import type { CafePresence } from '../src/features/story/domain/ReadingPresence.js';

interface ReadingCafeWindow {
  __setReadingPresence(value: CafePresence | null): void;
  __remountMapView(workspace?: string): void;
  __mapOpenedNotes: string[];
}

export async function verifyReadingCafe(
  page: Page,
  pageRef: { id: string; title: string },
  previewDirectory: string,
): Promise<void> {
  const setPresence = (value: CafePresence | null) =>
    page.evaluate(
      (presence) => (window as unknown as ReadingCafeWindow).__setReadingPresence(presence),
      value,
    );
  const remount = (workspace: string) =>
    page.evaluate(
      (key) => (window as unknown as ReadingCafeWindow).__remountMapView(key),
      workspace,
    );
  const presence = (characterId: CafePresence['characterId']): CafePresence => ({
    slotKey: '2026-12-13:dawn',
    characterId,
    item: {
      id: 'reading-item',
      characterId,
      pageId: pageRef.id,
      reason: characterId === 'map-visitor' ? 'structure-gap' : 'emotional',
      score: 0.8,
    },
    selectedAt: 1,
    forced: false,
  });

  await setPresence(presence('map-visitor'));
  await remount('verify-reading-cafe-sheep');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  const room = page.getByRole('dialog', { name: '咖啡屋' });
  assert.equal(await room.locator('.story-guest').count(), 1);
  assert.equal(await room.getByRole('button', { name: '和羊女士交谈' }).count(), 1);
  await room.getByRole('button', { name: '和羊女士交谈' }).click();
  await room.getByText('桌上的餐巾我叠好了。', { exact: false }).waitFor();
  assert.equal(await room.locator('.story-reading').isVisible(), true);
  assert.match((await room.locator('.story-reading-copy').textContent()) ?? '', /路标/);
  assert.equal(await room.locator('.story-task-progress').count(), 0);
  assert.equal(await room.locator('.story-agreement').count(), 0);
  await room.screenshot({ path: path.join(previewDirectory, 'story-cafe-reading.png') });
  await room.getByRole('button', { name: '去看看这一页' }).click();
  await room.waitFor({ state: 'hidden' });
  assert.equal(
    await page.evaluate(() => (window as unknown as ReadingCafeWindow).__mapOpenedNotes.at(-1)),
    pageRef.id,
  );

  await setPresence(presence('cafe-regular'));
  await remount('verify-reading-cafe-girl');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  assert.equal(await room.locator('.story-guest').count(), 1);
  await room.getByRole('button', { name: '和窗边的常客交谈' }).click();
  await room.getByText('这边还有个空位。').waitFor();
  assert.match((await room.locator('.story-reading-copy').textContent()) ?? '', /沉/);
  await room.getByRole('button', { name: '出门' }).click();

  await setPresence({ ...presence('cafe-regular'), item: null });
  await remount('verify-reading-cafe-empty');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('少女今天没有带书').waitFor();
  await room.getByRole('button', { name: '出门' }).click();

  await setPresence({ ...presence('map-visitor'), slotKey: '2026-12-13:dawn' });
  await remount('verify-reading-cafe-change');
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByRole('button', { name: '出门' }).click();
  await setPresence({ ...presence('trail-partner'), slotKey: '2026-12-13:afternoon' });
  await page.getByRole('button', { name: '去咖啡屋' }).click();
  await room.getByText('窗边的位置换了一个人。').waitFor();
  await room.getByRole('button', { name: '出门' }).click();
  await setPresence(null);
}

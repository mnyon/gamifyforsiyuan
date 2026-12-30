import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import type { CafePresence } from '../../src/features/story/domain/ReadingPresence.js';

export interface ReadingCafeWindow {
  __openHabiticaPanel(): void;
  __setReadingPresence(value: CafePresence | null): void;
  __setCafePages(value: Record<string, { title: string; text: string }>): void;
  __deliverCafeNotice(text: string, expression?: string): Promise<boolean> | undefined;
  __remountMapView(workspace?: string): void;
  __deferCafeLoads(enabled: boolean): void;
  __pendingCafeLoadCount(): number;
  __resolveCafeLoad(index: number, value: CafePresence): void;
  __gamifyCafe: {
    summary(): {
      visits: number;
      entries: number;
      memories: number;
      traces: number;
      preferences: {
        replyEnabled: boolean;
        shareMemory: boolean;
        shareReadingWindow: boolean;
        developerTools: boolean;
      };
    };
    export(options?: { notes?: boolean; diagnostics?: boolean }): string;
    download(options?: { notes?: boolean; diagnostics?: boolean }): void;
  };
}

export function openHabiticaPanel(page: Page): Promise<void> {
  return page.evaluate(() => (window as unknown as ReadingCafeWindow).__openHabiticaPanel());
}

export async function verifyGirlPortrait(room: Locator): Promise<void> {
  const portrait = room.getByRole('img', { name: '少女立绘' });
  await portrait.waitFor();
  assert.equal(await portrait.evaluate((element) => element.tagName.toLowerCase()), 'svg');
  assert.equal(await portrait.getAttribute('data-character'), 'cafe-regular');
  assert.equal(await portrait.getAttribute('data-pose'), 'bust');
  assert.equal(await portrait.getAttribute('data-expression'), 'looking-room');
}

export function createCafeFixture(page: Page, pageId: string, previewDirectory: string) {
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
  const summary = () =>
    page.evaluate(() => (window as unknown as ReadingCafeWindow).__gamifyCafe.summary());
  const presence = (): CafePresence => ({
    slotKey: '2026-12-13:dawn',
    characterId: 'cafe-regular',
    item: {
      id: 'reading-item',
      characterId: 'cafe-regular',
      pageId,
      reason: 'emotional',
      score: 0.8,
    },
    selectedAt: 1,
    forced: false,
  });

  const room = page.getByRole('dialog', { name: '咖啡屋' });
  const echo = room.locator('.cafe-echo');
  const book = room.getByRole('button', { name: '窗边手记' });
  return { page, previewDirectory, room, echo, book, setPresence, remount, summary, presence };
}

export type CafeFixture = ReturnType<typeof createCafeFixture>;

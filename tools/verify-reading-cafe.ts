import type { Page } from 'playwright-core';
import { createCafeFixture } from './verify-reading-cafe/fixture.js';
import {
  verifyCafeEntrance,
  verifyCafeSidebarAndPanorama,
  verifyCafeAmbience,
} from './verify-reading-cafe/room.js';
import {
  verifyReturnVisits,
  verifyVisitWithoutReadingItem,
  verifyDelayedVisit,
} from './verify-reading-cafe/visits.js';
import {
  verifyRecalledMemory,
  verifyReadingHistoryAndPrivacy,
} from './verify-reading-cafe/memory.js';
import { verifyUnreadNotice, verifyLiveNotice } from './verify-reading-cafe/notices.js';
import { verifyRichReplyApi } from './verify-reading-cafe/rich-reply.js';
import {
  verifyStoryCorrection,
  verifyStoryPackAndKeepsake,
} from './verify-reading-cafe/stories.js';

export async function verifyReadingCafe(
  page: Page,
  pageRef: { id: string; title: string },
  previewDirectory: string,
): Promise<void> {
  const cafe = createCafeFixture(page, pageRef.id, previewDirectory);

  await verifyCafeEntrance(cafe);
  await verifyCafeSidebarAndPanorama(cafe);
  await verifyReturnVisits(cafe);
  await verifyRecalledMemory(cafe);
  await verifyReadingHistoryAndPrivacy(cafe);
  await verifyUnreadNotice(cafe);
  await verifyLiveNotice(cafe);
  await verifyCafeAmbience(cafe);

  // Keep the reading item absent across the story and empty-room workspaces.
  await cafe.setPresence({ ...cafe.presence(), item: null });
  await verifyStoryCorrection(cafe);
  await verifyStoryPackAndKeepsake(cafe);
  await verifyVisitWithoutReadingItem(cafe);
  await verifyDelayedVisit(cafe);
  await verifyRichReplyApi(cafe);
  await cafe.setPresence(null);
}

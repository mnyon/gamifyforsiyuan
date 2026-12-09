export interface MapEncounterProgress {
  anchorPageId: string;
  pageId: string;
  reported: boolean;
}

export const mapVisitorIds = ['map-visitor', 'trail-partner'] as const;
export type MapVisitorId = (typeof mapVisitorIds)[number];

export interface StoryProgress {
  encounters: Partial<Record<MapVisitorId, MapEncounterProgress>>;
  completedConversations: readonly string[];
}

export const EMPTY_STORY_PROGRESS: StoryProgress = { encounters: {}, completedConversations: [] };

export function completeConversation(
  progress: StoryProgress,
  conversationId: string,
): StoryProgress {
  if (progress.completedConversations.includes(conversationId)) return progress;
  return {
    ...progress,
    completedConversations: [...progress.completedConversations, conversationId],
  };
}

export interface StoryLocation {
  pageId: string;
  regionId: string;
  title: string;
  incomingReferences: number;
  childCount: number;
}

export interface StoryEncounter {
  visitor: MapVisitorId;
  anchor: StoryLocation;
  pages: readonly StoryLocation[];
}

const locationSignals: Record<
  MapVisitorId,
  keyof Pick<StoryLocation, 'incomingReferences' | 'childCount'>
> = {
  'map-visitor': 'incomingReferences',
  'trail-partner': 'childCount',
};

export function visitorStage(
  progress: MapEncounterProgress | undefined,
): 'empty' | 'invited' | 'reported' {
  if (!progress) return 'empty';
  return progress.reported ? 'reported' : 'invited';
}

export function findEncounter(
  visitor: MapVisitorId,
  visibleLocations: readonly StoryLocation[],
  progress: MapEncounterProgress | undefined,
): StoryEncounter | undefined {
  const signal = locationSignals[visitor];
  const ordered = [...visibleLocations].sort((a, b) =>
    a.pageId < b.pageId ? -1 : a.pageId > b.pageId ? 1 : 0,
  );
  const anchor = progress
    ? ordered.find((location) => location.pageId === progress.anchorPageId)
    : ordered.filter((location) => location[signal] >= 2).sort((a, b) => b[signal] - a[signal])[0];
  if (!anchor) return undefined;
  return {
    visitor,
    anchor,
    pages: [
      anchor,
      ...ordered.filter((location) => location !== anchor && location.regionId === anchor.regionId),
    ],
  };
}

export function chooseStartingPage(
  current: MapEncounterProgress | undefined,
  encounter: StoryEncounter,
  pageId: string,
): MapEncounterProgress {
  if (current) {
    if (current.anchorPageId === encounter.anchor.pageId && current.pageId === pageId)
      return current;
    throw new Error('这次相遇已有起点。');
  }
  if (!encounter.pages.some((page) => page.pageId === pageId))
    throw new Error('页面不在这次相遇的范围内。');
  return { anchorPageId: encounter.anchor.pageId, pageId, reported: false };
}

export function reportTidying(current: MapEncounterProgress | undefined): MapEncounterProgress {
  if (!current) throw new Error('请先选定一篇作为起点的笔记。');
  return current.reported ? current : { ...current, reported: true };
}

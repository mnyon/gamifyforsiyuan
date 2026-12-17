export interface MapEncounterProgress {
  anchorPageId: string;
  pageId: string;
  reported: boolean;
}

export interface MapVisitorProgress extends MapEncounterProgress {
  followUps?: Partial<Record<string, MapEncounterProgress>>;
}

export const mapVisitorIds = ['map-visitor', 'trail-partner'] as const;
export type MapVisitorId = (typeof mapVisitorIds)[number];

export interface StoryProgress {
  encounters: Partial<Record<MapVisitorId, MapVisitorProgress>>;
  completedConversations: readonly string[];
}

export const EMPTY_STORY_PROGRESS: StoryProgress = { encounters: {}, completedConversations: [] };

export function followUpProgress(
  progress: MapVisitorProgress | undefined,
  id: string,
): MapEncounterProgress | undefined {
  const records = progress?.followUps;
  return records && Object.hasOwn(records, id) ? records[id] : undefined;
}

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
  followUpId?: string;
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
  followUp?: { id: string; previous: MapEncounterProgress },
): StoryEncounter | undefined {
  const signal = locationSignals[visitor];
  const ordered = [...visibleLocations].sort((a, b) =>
    a.pageId < b.pageId ? -1 : a.pageId > b.pageId ? 1 : 0,
  );
  const anchor = progress
    ? ordered.find((location) => location.pageId === progress.anchorPageId)
    : followUp
      ? nearbyFollowUp(ordered, followUp.previous, signal)
      : ordered
          .filter((location) => visitor === 'trail-partner' || location[signal] >= 2)
          .sort((a, b) => b[signal] - a[signal])[0];
  if (!anchor) return undefined;
  return {
    visitor,
    followUpId: followUp?.id,
    anchor,
    pages: [
      anchor,
      ...ordered.filter(
        (location) =>
          location !== anchor &&
          location.regionId === anchor.regionId &&
          location.pageId !== followUp?.previous.pageId,
      ),
    ],
  };
}

function nearbyFollowUp(
  locations: readonly StoryLocation[],
  previous: MapEncounterProgress,
  signal: (typeof locationSignals)[MapVisitorId],
): StoryLocation | undefined {
  const lastPage = locations.find((location) => location.pageId === previous.pageId);
  const lastRegion =
    lastPage?.regionId ??
    locations.find((location) => location.pageId === previous.anchorPageId)?.regionId;
  const unvisitedPages = locations.filter(
    (location) => location.pageId !== previous.pageId && location.pageId !== previous.anchorPageId,
  );
  return (
    unvisitedPages.find((location) => location.regionId === lastRegion) ??
    unvisitedPages.sort((a, b) => b[signal] - a[signal])[0] ??
    locations.find((location) => location.pageId === previous.anchorPageId) ??
    lastPage
  );
}

export function recordEncounter(
  progress: StoryProgress,
  visitor: MapVisitorId,
  encounter: MapEncounterProgress,
  followUpId?: string,
): StoryProgress {
  const previous = progress.encounters[visitor];
  let next: MapVisitorProgress = encounter;
  if (followUpId) {
    if (!previous?.reported) throw new Error('请先回报前一次约定。');
    if (followUpProgress(previous, followUpId) === encounter) return progress;
    next = { ...previous, followUps: { ...previous.followUps, [followUpId]: encounter } };
  } else if (previous === encounter) return progress;
  return { ...progress, encounters: { ...progress.encounters, [visitor]: next } };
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

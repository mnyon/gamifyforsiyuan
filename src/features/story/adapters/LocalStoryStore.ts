import type { StoryStore } from '../application/Story.js';
import {
  EMPTY_STORY_PROGRESS,
  mapVisitorIds,
  type MapEncounterProgress,
  type MapVisitorProgress,
  type StoryProgress,
} from '../domain/StoryProgress.js';

function isEncounter(value: unknown): value is MapEncounterProgress {
  return (
    !!value &&
    typeof value === 'object' &&
    'anchorPageId' in value &&
    typeof value.anchorPageId === 'string' &&
    !!value.anchorPageId &&
    'pageId' in value &&
    typeof value.pageId === 'string' &&
    !!value.pageId &&
    'reported' in value &&
    typeof value.reported === 'boolean'
  );
}

function isVisitorProgress(value: unknown): value is MapVisitorProgress {
  if (!isEncounter(value)) return false;
  if (!('followUps' in value)) return true;
  const { followUps } = value;
  return (
    value.reported &&
    !!followUps &&
    typeof followUps === 'object' &&
    !Array.isArray(followUps) &&
    Object.entries(followUps).every(
      ([id, encounter]) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && isEncounter(encounter),
    )
  );
}

export class LocalStoryStore implements StoryStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':story';
  }

  read(): StoryProgress {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return EMPTY_STORY_PROGRESS;
    const value: unknown = JSON.parse(raw);
    if (
      value &&
      typeof value === 'object' &&
      'version' in value &&
      value.version === 1 &&
      isEncounter(value)
    ) {
      const { anchorPageId, pageId, reported } = value;
      return {
        encounters: { 'map-visitor': { anchorPageId, pageId, reported } },
        completedConversations: [],
      };
    }
    if (
      !value ||
      typeof value !== 'object' ||
      !('version' in value) ||
      (value.version !== 2 && value.version !== 3 && value.version !== 4 && value.version !== 5) ||
      !('completedConversations' in value) ||
      !Array.isArray(value.completedConversations) ||
      !value.completedConversations.every((id: unknown) => typeof id === 'string' && !!id)
    )
      throw new Error('故事记录格式不正确。');
    const completedConversations = value.completedConversations;
    if (value.version === 2 && 'encounter' in value) {
      if (value.encounter === null) return { encounters: {}, completedConversations };
      if (isEncounter(value.encounter))
        return { encounters: { 'map-visitor': value.encounter }, completedConversations };
    }
    if (
      (value.version === 3 || value.version === 4 || value.version === 5) &&
      'encounters' in value
    ) {
      const { encounters } = value;
      if (
        encounters &&
        typeof encounters === 'object' &&
        !Array.isArray(encounters) &&
        Object.entries(encounters).every(
          ([id, encounter]) =>
            mapVisitorIds.some((visitor) => visitor === id) && isVisitorProgress(encounter),
        )
      )
        return { encounters, completedConversations };
    }
    throw new Error('故事记录格式不正确。');
  }

  async update(change: (current: StoryProgress) => StoryProgress): Promise<void> {
    const write = () => {
      const current = this.read();
      const next = change(current);
      if (current !== next) this.storage.setItem(this.key, JSON.stringify({ version: 5, ...next }));
    };
    if (this.locks) await this.locks.request(this.key, write);
    else write();
  }
}

import type { StoryStore } from '../application/Story.js';
import {
  EMPTY_STORY_PROGRESS,
  mapVisitorIds,
  type MapEncounterProgress,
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
      (value.version !== 2 && value.version !== 3) ||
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
    if (value.version === 3 && 'encounters' in value) {
      const { encounters } = value;
      if (
        encounters &&
        typeof encounters === 'object' &&
        !Array.isArray(encounters) &&
        Object.entries(encounters).every(
          ([id, encounter]) =>
            mapVisitorIds.some((visitor) => visitor === id) && isEncounter(encounter),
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
      if (current !== next) this.storage.setItem(this.key, JSON.stringify({ version: 3, ...next }));
    };
    if (this.locks) await this.locks.request(this.key, write);
    else write();
  }
}

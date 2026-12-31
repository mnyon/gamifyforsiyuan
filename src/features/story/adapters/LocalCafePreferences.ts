import {
  defaultCafePreferences,
  type CafePreferences,
  type CafePreferencesStore,
} from '../application/CafeChatPorts.js';

function parsePreferences(value: unknown): CafePreferences | undefined {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1)
    return undefined;
  if (
    !('replyEnabled' in value) ||
    typeof value.replyEnabled !== 'boolean' ||
    !('shareMemory' in value) ||
    typeof value.shareMemory !== 'boolean' ||
    !('shareReadingWindow' in value) ||
    typeof value.shareReadingWindow !== 'boolean'
  )
    return undefined;
  return {
    ...('cadence' in value &&
    (value.cadence === 'quiet' || value.cadence === 'natural' || value.cadence === 'lively')
      ? { cadence: value.cadence }
      : {}),
    richReplyEnabled:
      'richReplyEnabled' in value && typeof value.richReplyEnabled === 'boolean'
        ? value.richReplyEnabled
        : defaultCafePreferences.richReplyEnabled === true,
    replyEnabled: value.replyEnabled,
    shareMemory: value.shareMemory,
    shareReadingWindow: value.shareReadingWindow,
    developerTools:
      'developerTools' in value && typeof value.developerTools === 'boolean'
        ? value.developerTools
        : false,
  };
}

export class LocalCafePreferences implements CafePreferencesStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':cafe-preferences';
  }

  read(): CafePreferences {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return defaultCafePreferences;
    try {
      return parsePreferences(JSON.parse(raw)) ?? defaultCafePreferences;
    } catch {
      return defaultCafePreferences;
    }
  }

  async update(change: (current: CafePreferences) => CafePreferences): Promise<void> {
    const save = () => {
      const current = this.read();
      const next = change(current);
      if (next !== current) this.storage.setItem(this.key, JSON.stringify({ version: 1, ...next }));
    };
    if (this.locks) await this.locks.request(this.key, save);
    else save();
  }
}

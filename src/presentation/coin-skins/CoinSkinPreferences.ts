import { JsonFileStore, type FileFetcher } from '../../adapters/siyuan/JsonFileStore.js';
import { normalizeCoinSkin, type CoinSkinPreference } from './skins.js';

const DOCUMENT_VERSION = 1;
const LEGACY_STORAGE_KEY = 'gamify-for-siyuan:coinSkin';
type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface CoinSkinSnapshot {
  preference: CoinSkinPreference;
  updatedAt: number;
}

export interface CoinSkinSaveResult {
  snapshot: CoinSkinSnapshot;
  local: boolean;
  shared: boolean;
}

export interface CoinSkinSelection {
  snapshot: CoinSkinSnapshot;
  syncShared: boolean;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function snapshot(value: unknown): CoinSkinSnapshot {
  if (!record(value) || value.version !== DOCUMENT_VERSION || !record(value.coinSkin))
    throw new Error('金币外观配置格式不正确');
  const updatedAt =
    typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) && value.updatedAt >= 0
      ? value.updatedAt
      : 0;
  return { preference: normalizeCoinSkin(value.coinSkin), updatedAt };
}

export function selectCoinSkin(
  local: CoinSkinSnapshot | null,
  shared: CoinSkinSnapshot | null,
): CoinSkinSelection | null {
  if (!local && !shared) return null;
  if (!shared) return { snapshot: local!, syncShared: true };
  if (!local || shared.updatedAt >= local.updatedAt) return { snapshot: shared, syncShared: false };
  return { snapshot: local, syncShared: true };
}

/**
 * Keeps coin appearance in the SiYuan workspace file as well as this device's
 * local storage. The workspace file follows SiYuan sync; the timestamp lets a
 * newer local choice survive an older remote copy after a failed file write.
 */
export class CoinSkinPreferences {
  private readonly file: JsonFileStore;
  private readonly localKey: string;

  constructor(
    name: string,
    scope: string,
    private readonly storage?: PreferenceStorage,
    fetcher?: FileFetcher,
  ) {
    this.file = new JsonFileStore(name, 'appearance.json', fetcher);
    this.localKey = scope + ':coinSkin';
  }

  get path(): string {
    return this.file.path;
  }

  readLocal(): CoinSkinSnapshot | null {
    try {
      const storage = this.storage ?? globalThis.localStorage;
      const current = storage.getItem(this.localKey);
      if (current !== null) {
        try {
          return snapshot(JSON.parse(current));
        } catch {
          // Fall through to the legacy value so an interrupted old save cannot
          // hide an appearance that is still valid.
        }
      }
      const legacy = storage.getItem(LEGACY_STORAGE_KEY);
      if (legacy === null) return null;
      return { preference: normalizeCoinSkin(JSON.parse(legacy)), updatedAt: 0 };
    } catch {
      return null;
    }
  }

  async readShared(): Promise<CoinSkinSnapshot | null> {
    const value = await this.file.read();
    return value === null ? null : snapshot(value);
  }

  async save(preference: CoinSkinPreference): Promise<CoinSkinSaveResult> {
    const next: CoinSkinSnapshot = {
      preference: normalizeCoinSkin(preference),
      updatedAt: Date.now(),
    };
    let local = false,
      shared = false;
    local = this.cache(next);
    try {
      await this.writeShared(next);
      shared = true;
    } catch {
      // Keep the newer local snapshot for the next startup repair.
    }
    if (!local && !shared) throw new Error('无法保存金币外观，请重试。');
    return { snapshot: next, local, shared };
  }

  cache(value: CoinSkinSnapshot): boolean {
    try {
      (this.storage ?? globalThis.localStorage).setItem(
        this.localKey,
        JSON.stringify({
          version: DOCUMENT_VERSION,
          coinSkin: value.preference,
          updatedAt: value.updatedAt,
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  async writeShared(value: CoinSkinSnapshot): Promise<void> {
    await this.file.write({
      version: DOCUMENT_VERSION,
      coinSkin: value.preference,
      updatedAt: value.updatedAt,
    });
  }
}

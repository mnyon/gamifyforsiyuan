import type { ReadingStateStore } from '../application/ReadingPorts.js';
import {
  emptyReadingPresence,
  type CafePresence,
  type MapPresence,
  type ReadingPresenceState,
} from '../domain/ReadingPresence.js';
import {
  emptyReadingWindow,
  type ReadingWindow,
  type ReadingWindowEntry,
} from '../domain/ReadingWindow.js';
import { emptyReadingState, type ReadingState } from '../domain/ReadingState.js';
import {
  isReadingCharacterId,
  isReadingItem,
  type ReadingCharacterId,
} from '../domain/ReadingTypes.js';

type RecordValue = Record<string, unknown>;

function record(value: unknown, label: string): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${label}格式不正确。`);
  return value as RecordValue;
}

function nonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value) throw new Error(`${label}格式不正确。`);
  return value;
}

function nonNegative(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0)
    throw new Error(`${label}格式不正确。`);
  return value as number;
}

function boolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${label}格式不正确。`);
  return value;
}

function windowEntry(value: unknown): ReadingWindowEntry {
  const entry = record(value, '阅读窗口条目');
  return {
    pageId: nonEmptyString(entry.pageId, '阅读页面 ID'),
    lastAt: nonNegative(entry.lastAt, '阅读时间'),
    opens: nonNegative(entry.opens, '阅读次数'),
    edits: nonNegative(entry.edits, '编辑次数'),
  };
}

function parseWindow(value: unknown): ReadingWindow {
  const window = record(value, '阅读窗口');
  if (!Array.isArray(window.entries)) throw new Error('阅读窗口格式不正确。');
  const entries = window.entries.map(windowEntry);
  if (new Set(entries.map((entry) => entry.pageId)).size !== entries.length)
    throw new Error('阅读窗口页面重复。');
  return { entries };
}

function parseCafe(value: unknown): CafePresence {
  const cafe = record(value, '咖啡馆在场状态');
  if (!isReadingCharacterId(cafe.characterId)) throw new Error('咖啡馆角色格式不正确。');
  if (cafe.item !== null && !isReadingItem(cafe.item)) throw new Error('咖啡馆阅读项格式不正确。');
  return {
    slotKey: nonEmptyString(cafe.slotKey, '咖啡馆时段'),
    characterId: cafe.characterId,
    item: cafe.item,
    selectedAt: nonNegative(cafe.selectedAt, '咖啡馆选择时间'),
    forced: boolean(cafe.forced, '咖啡馆强制标记'),
    ...(cafe.itemOpened !== undefined && {
      itemOpened: boolean(cafe.itemOpened, '咖啡馆已读标记'),
    }),
  };
}

function parseMapPresence(value: unknown): MapPresence {
  const presence = record(value, '地图在场状态');
  if (!isReadingCharacterId(presence.characterId)) throw new Error('地图角色格式不正确。');
  if (!isReadingItem(presence.item) || presence.item.characterId !== presence.characterId)
    throw new Error('地图阅读项格式不正确。');
  return {
    characterId: presence.characterId,
    item: presence.item,
    selectedAt: nonNegative(presence.selectedAt, '地图选择时间'),
    ...(presence.consumedAt !== undefined && {
      consumedAt: nonNegative(presence.consumedAt, '地图消耗时间'),
    }),
  };
}

function parseMap(value: unknown): Partial<Record<ReadingCharacterId, MapPresence>> {
  if (value === undefined) return {};
  const map = record(value, '地图在场集合');
  const result: Partial<Record<ReadingCharacterId, MapPresence>> = {};
  for (const [key, entry] of Object.entries(map)) {
    if (!isReadingCharacterId(key)) throw new Error('地图角色格式不正确。');
    const presence = parseMapPresence(entry);
    if (presence.characterId !== key) throw new Error('地图角色与阅读项不一致。');
    result[key] = presence;
  }
  return result;
}

function parseEmotionalPages(value: unknown): readonly string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string' && !!item))
    throw new Error('情感阅读页面格式不正确。');
  return [...new Set(value)];
}

function parsePresence(value: unknown): ReadingPresenceState {
  if (value === undefined) return emptyReadingPresence();
  const presence = record(value, '阅读在场状态');
  return {
    ...(presence.cafe !== undefined && { cafe: parseCafe(presence.cafe) }),
    ...(presence.mapDayKey !== undefined && {
      mapDayKey: nonEmptyString(presence.mapDayKey, '地图日期'),
    }),
    map: parseMap(presence.map),
    ...(presence.regularMapReadingOpened !== undefined && {
      regularMapReadingOpened: boolean(presence.regularMapReadingOpened, '窗边常客地图已读标记'),
    }),
    ...(presence.emotionalSlotKey !== undefined && {
      emotionalSlotKey: nonEmptyString(presence.emotionalSlotKey, '情感时段'),
    }),
    emotionalPageIds: parseEmotionalPages(presence.emotionalPageIds),
    ...(presence.emotionalConsumedSlotKey !== undefined && {
      emotionalConsumedSlotKey: nonEmptyString(presence.emotionalConsumedSlotKey, '情感已消费时段'),
    }),
  };
}

export function parseReadingState(value: unknown): ReadingState {
  const root = record(value, '阅读状态');
  if (root.version !== 1) throw new Error('阅读状态版本不正确。');
  return {
    readingWindow:
      root.readingWindow === undefined ? emptyReadingWindow() : parseWindow(root.readingWindow),
    presence: parsePresence(root.presence),
  };
}

export class LocalReadingStateStore implements ReadingStateStore {
  private readonly key: string;

  constructor(
    workspaceKey: string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly locks?: LockManager,
  ) {
    this.key = workspaceKey + ':reading';
  }

  read(): ReadingState {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return emptyReadingState();
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch (error) {
      if (error instanceof SyntaxError) return emptyReadingState();
      throw error;
    }
    if (value && typeof value === 'object' && 'version' in value && value.version !== 1)
      throw new Error('阅读状态版本不正确。');
    try {
      return parseReadingState(value);
    } catch {
      // The local reading window and presence can be rebuilt on the next update.
      return emptyReadingState();
    }
  }

  async update(change: (current: ReadingState) => ReadingState): Promise<void> {
    const write = () => {
      const current = this.read();
      const next = change(current);
      if (current !== next) this.storage.setItem(this.key, JSON.stringify({ version: 1, ...next }));
    };
    if (this.locks) await this.locks.request(this.key, write);
    else write();
  }
}

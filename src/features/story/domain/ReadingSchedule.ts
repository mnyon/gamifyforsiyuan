import type { ReadingWindow } from './ReadingWindow.js';
import { pagesVisitedSince } from './ReadingWindow.js';

export type DayPeriod = 'dawn' | 'afternoon' | 'dusk' | 'night';

export const dayPeriods: readonly DayPeriod[] = ['dawn', 'afternoon', 'dusk', 'night'];

export interface PeriodInfo {
  period: DayPeriod;
  slotKey: string;
  startsAt: number;
  endsAt: number;
}

export const readingCooldownMs = 2 * 60 * 60 * 1000;
export const readingCooldownVisits = 5;

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

function atLocal(now: number, dayOffset: number, hour: number): number {
  const date = new Date(now);
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, 0, 0, 0);
  return date.getTime();
}

export function periodAt(now: number): PeriodInfo {
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('时段时钟不正确');
  const hour = new Date(now).getHours();
  if (hour >= 6 && hour < 11)
    return {
      period: 'dawn',
      slotKey: localDateKey(new Date(now)) + ':dawn',
      startsAt: atLocal(now, 0, 6),
      endsAt: atLocal(now, 0, 11),
    };
  if (hour >= 11 && hour < 17)
    return {
      period: 'afternoon',
      slotKey: localDateKey(new Date(now)) + ':afternoon',
      startsAt: atLocal(now, 0, 11),
      endsAt: atLocal(now, 0, 17),
    };
  if (hour >= 17 && hour < 22)
    return {
      period: 'dusk',
      slotKey: localDateKey(new Date(now)) + ':dusk',
      startsAt: atLocal(now, 0, 17),
      endsAt: atLocal(now, 0, 22),
    };
  if (hour >= 22)
    return {
      period: 'night',
      slotKey: localDateKey(new Date(now)) + ':night',
      startsAt: atLocal(now, 0, 22),
      endsAt: atLocal(now, 1, 6),
    };
  const previous = new Date(now);
  previous.setDate(previous.getDate() - 1);
  return {
    period: 'night',
    slotKey: localDateKey(previous) + ':night',
    startsAt: atLocal(now, -1, 22),
    endsAt: atLocal(now, 0, 6),
  };
}

export function mapDayKey(now: number): string {
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('地图时钟不正确');
  const shifted = new Date(now);
  shifted.setHours(shifted.getHours() - 4);
  return localDateKey(shifted);
}

export function mapCooldownElapsed(
  consumedAt: number | undefined,
  pageId: string,
  now: number,
  readingWindow: ReadingWindow,
): boolean {
  if (consumedAt === undefined) return true;
  if (now >= consumedAt + readingCooldownMs) return true;
  return pagesVisitedSince(readingWindow, consumedAt, pageId).length >= readingCooldownVisits;
}

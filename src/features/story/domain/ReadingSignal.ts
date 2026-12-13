import type { ReadingCharacterId, ReadingItemReason } from './ReadingTypes.js';

export interface NoteSignal {
  pageId: string;
  path: string | null;
  updatedAt: number | null;
  blockCount: number;
  headingCount: number;
  tableCount: number;
  imageCount: number;
  characters: number;
  emotionTerms: number;
  emotionHits: number;
}

export interface ScoredSignal {
  reason: ReadingItemReason;
  score: number;
}

export const defaultEmotionKeywords = [
  '绝望',
  '痛苦',
  '悲伤',
  '焦虑',
  '死亡',
  '孤独',
  '崩溃',
  '恐惧',
  '抑郁',
  '无助',
  '眼泪',
  '心碎',
  '失去',
  '折磨',
  '窒息',
  '厌倦',
  '愤怒',
  '后悔',
  '遗憾',
  '挣扎',
  'despair',
  'pain',
  'sad',
  'sadness',
  'death',
  'anxiety',
  'anxious',
  'grief',
  'lonely',
  'alone',
  'depression',
  'fear',
  'cry',
  'crying',
  'heartbreak',
  'hopeless',
  'suffering',
  'angry',
  'regret',
] as const;

const excludedPath = /模板|索引|导航|归档|(?:^|[\s/])(?:template|index|moc|archive)(?:$|[\s/])/i;

export function isExcludedReadingPath(path: string | null): boolean {
  return !!path && excludedPath.test(path);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function occurrences(text: string, term: string): number {
  if (!term) return 0;
  if (/^[a-z][a-z -]*$/i.test(term)) {
    return text.match(new RegExp('\\b' + escapeRegex(term) + '\\b', 'gi'))?.length ?? 0;
  }
  let count = 0;
  let offset = 0;
  while ((offset = text.indexOf(term, offset)) !== -1) {
    count++;
    offset += term.length;
  }
  return count;
}

export function analyzeEmotionTexts(
  texts: readonly string[],
  keywords: readonly string[] = defaultEmotionKeywords,
): { terms: number; hits: number } {
  const text = texts.join('\n').toLocaleLowerCase();
  let terms = 0;
  let hits = 0;
  for (const keyword of keywords) {
    const count = occurrences(text, keyword.toLocaleLowerCase());
    if (!count) continue;
    terms++;
    hits += count;
  }
  return { terms, hits };
}

export function isStrongEmotionalSignal(signal: NoteSignal): boolean {
  return signal.emotionTerms >= 2 && signal.emotionHits >= 3;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function structureGapScore(signal: NoteSignal): number {
  if (signal.blockCount < 30) return 0;
  const ratio = signal.headingCount / signal.blockCount;
  if (signal.headingCount === 0) return 0.55 + 0.45 * clamp((signal.blockCount - 30) / 170);
  if (ratio < 0.02) return 0.35 + 0.25 * clamp((0.02 - ratio) / 0.02);
  return 0;
}

export function visualDensityScore(signal: NoteSignal): number {
  if (signal.tableCount + signal.imageCount === 0) return 0;
  return clamp(0.25 + Math.min(4, signal.tableCount) * 0.15 + Math.min(6, signal.imageCount) * 0.1);
}

export function longNoteScore(signal: NoteSignal): number {
  if (signal.characters <= 1200) return 0;
  return 0.25 + 0.75 * clamp((signal.characters - 1200) / 5000);
}

export function emotionalScore(signal: NoteSignal): number {
  if (signal.emotionTerms < 2) return 0;
  return clamp(0.3 + signal.emotionTerms * 0.15 + signal.emotionHits * 0.05);
}

export function sparseScore(signal: NoteSignal): number {
  if (signal.blockCount <= 3) return 0.9;
  if (signal.blockCount <= 6) return 0.6;
  if (signal.blockCount <= 10) return 0.3;
  return 0;
}

function strongest(parts: readonly ScoredSignal[]): ScoredSignal | undefined {
  return parts.reduce<ScoredSignal | undefined>(
    (best, part) =>
      !best || part.score > best.score || (part.score === best.score && part.reason < best.reason)
        ? part
        : best,
    undefined,
  );
}

export function scoreSignalForCharacter(
  characterId: ReadingCharacterId,
  signal: NoteSignal,
): ScoredSignal | undefined {
  if (isExcludedReadingPath(signal.path)) return undefined;
  const structure = structureGapScore(signal);
  const visual = visualDensityScore(signal);
  const long = longNoteScore(signal);
  const emotional = emotionalScore(signal);
  const sparse = sparseScore(signal);
  const parts: ScoredSignal[] =
    characterId === 'cafe-regular'
      ? [
          { reason: 'emotional', score: emotional * 1.2 },
          { reason: 'structure-gap', score: structure * 0.25 },
          { reason: 'visual-density', score: visual * 0.15 },
        ]
      : characterId === 'map-visitor'
        ? [
            { reason: 'sparse', score: sparse },
            { reason: 'visual-density', score: visual * 0.7 },
            { reason: 'structure-gap', score: structure * 0.2 },
          ]
        : [
            { reason: 'long-note', score: long },
            { reason: 'structure-gap', score: structure * 0.45 },
            { reason: 'visual-density', score: visual * 0.15 },
          ];
  const best = strongest(parts);
  return best && best.score > 0.05 ? best : undefined;
}

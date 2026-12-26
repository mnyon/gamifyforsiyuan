import { cafeExpressions, type CafeExpression } from '../domain/CafeReaction.js';
import {
  selectCafeMemories,
  type CafeMemoryEntry,
  type CafePageExcerpt,
} from '../domain/CafeMemory.js';
import { periodAt } from '../domain/ReadingSchedule.js';
import type { CafeEntry } from './CafeJournal.js';

export interface CafeReplySceneLine {
  author: '少女' | '你';
  text: string;
}

export interface CafeReplyMemory {
  kind: string;
  text: string;
}

export interface CafeReplyPage {
  title: string;
  text: string;
}

export interface CafeReplyTurn {
  text: string;
  scene: readonly CafeReplySceneLine[];
  memories?: readonly CafeReplyMemory[];
  pages?: readonly CafeReplyPage[];
  moment?: string;
  period?: string;
}

export interface CafeModelReply {
  reply: string;
  expression: CafeExpression;
  action?: string;
  remember?: string;
}

export type CafeReply = (turn: CafeReplyTurn) => Promise<CafeModelReply>;

export interface CafeMapReasonTurn {
  title: string;
  excerpt: string;
  memories: readonly CafeReplyMemory[];
  period: string;
}

export type CafeMapReason = (turn: CafeMapReasonTurn) => Promise<string>;

/** Assemble the bounded single-turn context sent to the model. */
export function buildCafeReplyTurn(input: {
  text: string;
  now: number;
  entries: readonly CafeEntry[];
  memories: readonly CafeMemoryEntry[];
  pages: readonly CafePageExcerpt[];
}): CafeReplyTurn {
  const scene = input.entries
    .filter((entry) => entry.kind === 'player' || entry.kind === 'girl')
    .slice(-8)
    .map((entry) => ({
      author: entry.kind === 'girl' ? ('少女' as const) : ('你' as const),
      text: entry.text,
    }));
  const momentEntry = input.entries.find((entry) => entry.event?.startsWith('moment:'));
  const moment = momentEntry?.event?.slice('moment:'.length);
  const selected = selectCafeMemories(input.text, input.memories, 5).map(({ kind, text }) => ({
    kind,
    text,
  }));
  return {
    text: input.text,
    scene,
    ...(selected.length && { memories: selected }),
    ...(input.pages.length && {
      pages: input.pages.map(({ title, text }) => ({ title, text: text.slice(0, 400) })),
    }),
    ...(moment && { moment }),
    period: periodAt(input.now).period,
  };
}

function escapePlaceholders(value: string): string {
  return value.replaceAll('{{input}}', '\\u007b\\u007binput\\u007d\\u007d');
}

export function cafeReplyPrompt(turn: CafeReplyTurn): string {
  const data = escapePlaceholders(JSON.stringify(turn));
  return [
    '你是雨夜咖啡屋的窗边常客少女。你说话具体、亲近，有自己的看法，有时会主动开口。',
    '接住玩家这一次说的话，回应其中一个细节。只写一到三句角色对白。',
    '所附记忆和页面是你确实知道的事；未知的过往可以询问，不要捏造发生过的事。',
    '保持她的角色身份。不要替玩家写行动、决定剧情、作出诊断或要求玩家依赖你。',
    '只返回一个 JSON 对象，不要代码块或额外说明：',
    '{"reply":"角色对白","expression":"quiet|smiling|shy-blush|surprised|looking-room","action":"可选的一句极短动作","remember":"可选的一句她记住的事"}',
    data,
  ].join('\n');
}

export function cafeMapReasonPrompt(turn: CafeMapReasonTurn): string {
  const data = escapePlaceholders(JSON.stringify(turn));
  return [
    '你是雨夜咖啡屋的窗边常客少女。你在一页笔记旁停了一会儿，想告诉玩家你为什么来这里。',
    '根据这页的标题、片段和你的记忆，写一句不超过 40 字的理由，用她的口吻，不要捏造页面上没有的事。',
    '只返回一个 JSON 对象，不要代码块或额外说明：',
    '{"reason":"为什么停在这一页"}',
    data,
  ].join('\n');
}

function parseObject(raw: string, label: string): Record<string, unknown> {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error(`思源 AI 没有返回${label}。`);
  let value: unknown;
  try {
    value = JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    throw new Error(`思源 AI 没有返回${label}。`);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`思源 AI 没有返回${label}。`);
  return value as Record<string, unknown>;
}

function optionalText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text ? text.slice(0, max) : undefined;
}

export function parseCafeModelReply(raw: string): CafeModelReply {
  const value = parseObject(raw, '对白');
  const reply = optionalText(value.reply, 600);
  if (!reply) throw new Error('思源 AI 没有返回对白。');
  const expression =
    typeof value.expression === 'string' &&
    (cafeExpressions as readonly string[]).includes(value.expression)
      ? (value.expression as CafeExpression)
      : 'quiet';
  const action = optionalText(value.action, 80);
  const remember = optionalText(value.remember, 160);
  return {
    reply,
    expression,
    ...(action && { action }),
    ...(remember && { remember }),
  };
}

export function parseCafeMapReason(raw: string): string {
  const value = parseObject(raw, '理由');
  const reason = optionalText(value.reason, 80);
  if (!reason) throw new Error('思源 AI 没有返回理由。');
  return reason;
}

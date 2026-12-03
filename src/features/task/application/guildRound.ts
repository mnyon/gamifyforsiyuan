import type { TaskRun } from '../domain/objectives.js';
import type { RewardSpec } from '../domain/rewards.js';
import type { TaskOffer } from './taskBoard.js';

const score = { kind: 'habitica-score', count: 1 } as const;
const editingBonus = {
  kind: 'timed-bonus-score',
  appliesTo: ['text-edit'],
  durationMs: 30 * 60 * 1000,
  maxBonusScores: 3,
} as const satisfies RewardSpec;

const pools: readonly (readonly TaskOffer[])[] = [
  [1, 2, 3].map((count): TaskOffer => ({
    id: `todo-${count}`,
    title: '清理积压待办',
    description: `在最早创建的 10 条未完成 Todo 中完成 ${count} 条。`,
    definition: {
      id: `todo-${count}`,
      objective: {
        kind: 'complete-todos',
        count,
        target: { kind: 'todos', scope: { limit: 10, order: 'oldest' } },
      },
      rewards: [score],
    },
  })),
  [120, 160, 200].map((count): TaskOffer => ({
    id: `write-${count}`,
    title: '续写笔记',
    description: `在笔记中累计新增 ${count} 字。`,
    definition: {
      id: `write-${count}`,
      objective: {
        kind: 'change-characters',
        count,
        metric: 'inserted',
        target: { kind: 'workspace' },
      },
      rewards: [editingBonus],
    },
  })),
  [40, 60, 80].map((count): TaskOffer => ({
    id: `tidy-${count}`,
    title: '整理笔记',
    description: `编辑 2 个不同的块，并累计删除 ${count} 字。`,
    definition: {
      id: `tidy-${count}`,
      objective: {
        kind: 'all',
        items: [
          { kind: 'edit-blocks', count: 2, target: { kind: 'workspace' } },
          { kind: 'change-characters', count, metric: 'deleted', target: { kind: 'workspace' } },
        ],
      },
      rewards: [score],
    },
  })),
];

export interface GuildRound {
  id: string;
  day: string;
  offerIds: readonly string[];
  skipped: readonly string[];
  rerolled: boolean;
}

export type GuildCommand =
  | { kind: 'draw' }
  | { kind: 'reroll'; roundId: string }
  | { kind: 'choose'; roundId: string; offerId: string }
  | { kind: 'abandon'; runId: string };

export const guildOffer = (id: string) => pools.flat().find((offer) => offer.id === id);

export function drawGuildRound(
  id: string,
  day: string,
  random: () => number,
  previous?: GuildRound,
): GuildRound {
  const offerIds = pools.map((pool) => {
    const candidates = pool.filter((offer) => !previous?.offerIds.includes(offer.id));
    return candidates[Math.floor(random() * candidates.length)].id;
  });
  return { id, day, offerIds, skipped: [], rerolled: !!previous };
}

export function canDrawGuildRound(day: string, round?: GuildRound, run?: TaskRun): boolean {
  return !round || (round.day < day && (!run || !!run.completion));
}

export function validateGuildRound(value: unknown): asserts value is GuildRound {
  const round = value as Partial<GuildRound> | null;
  if (
    !round ||
    typeof round.id !== 'string' ||
    !round.id ||
    typeof round.day !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(round.day) ||
    typeof round.rerolled !== 'boolean' ||
    !Array.isArray(round.offerIds) ||
    round.offerIds.length !== pools.length ||
    !pools.every((pool, i) => pool.some((offer) => offer.id === round.offerIds?.[i])) ||
    !Array.isArray(round.skipped) ||
    new Set(round.skipped).size !== round.skipped.length ||
    !round.skipped.every((id) => round.offerIds?.includes(id))
  )
    throw new Error('进度文件格式不正确（guildRound）');
}

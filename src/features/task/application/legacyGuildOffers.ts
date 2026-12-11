// Previously saved rounds may still refer to these static offers by ID.
import type { RewardSpec } from '../domain/rewards.js';
import type { TaskOffer } from './taskBoard.js';

const score = { kind: 'habitica-score', count: 1 } as const;
const editingBonus = {
  kind: 'timed-bonus-score',
  appliesTo: ['text-edit'],
  durationMs: 30 * 60 * 1000,
  maxBonusScores: 3,
} as const satisfies RewardSpec;

export const legacyGuildOffers: readonly (readonly TaskOffer[])[] = [
  [1, 2, 3].map((count): TaskOffer => ({
    id: `todo-${count}`,
    title: '清理积压待办',
    description: `领取后完成任意 ${count} 条未完成 Todo。`,
    definition: {
      id: `todo-${count}`,
      objective: {
        kind: 'complete-todos',
        count,
        target: { kind: 'eligible-todos' },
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

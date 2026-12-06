/**
 * Guild round rules: candidate cards, daily draw/reroll, preferences and
 * reward previews. This module is deterministic and has no DOM or host APIs.
 */
import type { TaskRun } from '../domain/objectives.js';
import type { RewardSpec, TaskCompletion } from '../domain/rewards.js';
import { validateRewardSpecs } from '../domain/rewards.js';
import type { PageCandidate, TodoItem } from '../domain/types.js';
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

export interface GuildRound {
  id: string;
  day: string;
  offerIds: readonly string[];
  cards?: readonly GuildCard[];
  skipped: readonly string[];
  rerolled: boolean;
}

export const guildTypes = ['todo', 'write', 'tidy'] as const;
export type GuildType = (typeof guildTypes)[number];
export type GuildPreferences = Readonly<Partial<Record<GuildType, boolean>>>;
export interface GuildHistoryEntry {
  id: string;
  type: GuildType;
}
export const guildHistoryLimit = 12;

export interface GuildTodo {
  id: string;
  text: string;
}

export interface GuildCard {
  type: GuildType;
  difficulty: 'light' | 'normal' | 'challenge';
  count: number;
  blocks?: number;
  age: 0 | 1 | 2;
  before?: string;
  page?: { id: string; title: string };
  todos?: readonly GuildTodo[];
  rewards?: TaskCompletion['rewards'];
}

export type GuildCommand =
  | { kind: 'draw' }
  | { kind: 'reroll'; roundId: string }
  | { kind: 'choose'; roundId: string; offerId: string }
  | { kind: 'abandon'; runId: string }
  | { kind: 'prefer'; type: GuildType; enabled: boolean };

const cardId = (card: GuildCard) =>
  JSON.stringify([
    card.type,
    card.difficulty,
    card.count,
    card.blocks ?? 0,
    card.age,
    card.before ?? '',
    card.page?.id ?? '',
  ]);

// The history key excludes the moving age cutoff and age tier.
const varietyKey = (card: GuildCard) =>
  JSON.stringify([card.type, card.count, card.blocks ?? 0, card.page?.id ?? '', !!card.before]);

export const guildCard = (round: GuildRound, id: string) =>
  round.cards?.find((card) => cardId(card) === id);

export function guildHistoryEntry(round: GuildRound, id: string): GuildHistoryEntry | undefined {
  const card = guildCard(round, id);
  if (card) return { id: varietyKey(card), type: card.type };
  const type = guildTypes.find((kind) => id.startsWith(kind + '-'));
  return type ? { id, type } : undefined;
}

export function cardRewards(card: GuildCard): TaskCompletion['rewards'] {
  const extra = Math.min(3, card.age + (card.difficulty === 'challenge' ? 1 : 0));
  return extra
    ? [
        score,
        {
          kind: 'timed-bonus-score',
          durationMs: 30 * 60 * 1000,
          appliesTo: [card.type === 'todo' ? 'todo-complete' : 'text-edit'],
          maxBonusScores: extra,
        },
      ]
    : [score];
}

export function guildOffer(id: string, round?: GuildRound): TaskOffer | undefined {
  if (!round?.cards) return pools.flat().find((offer) => offer.id === id);
  const card = guildCard(round, id);
  if (!card) return;
  const { type, page, count, before, blocks = 2, age } = card;
  const ageDays = age === 2 ? 180 : 60;
  const title = page
    ? `${type === 'write' ? '补全' : '精简'}《${page.title}》`
    : type === 'write'
      ? '续写笔记'
      : type === 'tidy'
        ? '整理笔记'
        : '清理积压待办';
  const description = page
    ? `让这篇笔记的正文净${type === 'write' ? '增加' : '减少'} ${count} 字。`
    : type === 'todo'
      ? `领取后完成任意 ${count} 条${before ? `已积压至少 ${ageDays} 天的` : ''}未完成 Todo。`
      : type === 'write'
        ? `在笔记中累计新增 ${count} 字。`
        : `编辑 ${blocks} 个不同的块，并累计删除 ${count} 字。`;
  const workspace = { kind: 'workspace' } as const;
  const objective: TaskOffer['definition']['objective'] = page
    ? {
        kind: 'page-text-delta',
        pageId: page.id,
        direction: type === 'write' ? 'increase' : 'decrease',
        count,
      }
    : type === 'todo'
      ? {
          kind: 'complete-todos',
          count,
          target: { kind: 'eligible-todos', createdBefore: before },
        }
      : type === 'write'
        ? { kind: 'change-characters', count, metric: 'inserted', target: workspace }
        : {
            kind: 'all',
            items: [
              { kind: 'edit-blocks', count: blocks, target: workspace },
              { kind: 'change-characters', count, metric: 'deleted', target: workspace },
            ],
          };
  return {
    id,
    title,
    description,
    definition: { id, objective, rewards: card.rewards ?? cardRewards(card) },
  };
}

export function guildTypesEnabled(preferences?: GuildPreferences) {
  return guildTypes.filter((type) => preferences?.[type] !== false);
}

function cutoff(day: string, days: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10).replaceAll('-', '') + '000000';
}

function eligibleTodos(
  todos: readonly TodoItem[],
  before: string | undefined,
  count: number,
): GuildTodo[] {
  return [...todos]
    .filter(
      ({ created }) => !before || (!!created && /^\d{14}$/.test(created) && created <= before),
    )
    .sort(
      (left, right) =>
        (left.created ?? '').localeCompare(right.created ?? '') || left.id.localeCompare(right.id),
    )
    .slice(0, count)
    .map(({ id, text }) => ({
      id,
      text: text.replace(/\s+/g, ' ').trim().slice(0, 160) || '未命名 Todo',
    }));
}

export function guildCandidates(
  day: string,
  preferences: GuildPreferences | undefined,
  todos: readonly TodoItem[],
  pages: readonly PageCandidate[],
): GuildCard[] {
  const cards: GuildCard[] = [];
  const enabled = guildTypesEnabled(preferences);
  const older = cutoff(day, 60);
  const oldest = cutoff(day, 180);
  for (const type of enabled) {
    if (type === 'todo') {
      const open = todos.filter((todo) => todo.status === 'open');
      for (const [index, difficulty] of (['light', 'normal', 'challenge'] as const).entries()) {
        const count = index + 1;
        if (open.length < count) continue;
        const atLeast = (before: string) =>
          open.filter(({ created }) => !!created && /^\d{14}$/.test(created) && created <= before)
            .length >= count;
        const age = atLeast(oldest) ? 2 : atLeast(older) ? 1 : 0;
        const before = age === 2 ? oldest : age === 1 ? older : undefined;
        const previews = eligibleTodos(open, before, count);
        if (previews.length < count) continue;
        cards.push({
          type,
          difficulty,
          count,
          age,
          before,
          todos: previews,
        });
      }
      continue;
    }
    const counts = type === 'write' ? [80, 100, 140, 160, 220, 260] : [30, 40, 55, 65, 100, 120];
    counts.forEach((count, index) =>
      cards.push({
        type,
        count,
        age: 0,
        difficulty: index < 2 ? 'light' : index < 4 ? 'normal' : 'challenge',
        blocks: type === 'tidy' ? (index < 2 ? 1 : index < 4 ? 2 : 3) : undefined,
      }),
    );
  }
  for (const page of pages) {
    const path = page.path ?? page.title ?? '';
    if (/模板|索引|导航|归档|(?:^|[\s/])(?:template|index|moc|archive)(?:$|[\s/])/i.test(path))
      continue;
    const age =
      page.updated && /^\d{14}$/.test(page.updated)
        ? page.updated <= oldest
          ? 2
          : page.updated <= older
            ? 1
            : 0
        : 0;
    const target = { id: page.id, title: (page.title || '无标题笔记').slice(0, 120) };
    if (
      enabled.includes('write') &&
      page.textOnly &&
      page.blockCount <= 3 &&
      page.characterCount <= 180
    ) {
      cards.push({ type: 'write', page: target, difficulty: 'light', count: 80, age });
      cards.push({ type: 'write', page: target, difficulty: 'challenge', count: 220, age });
    }
    if (enabled.includes('tidy') && page.blockCount >= 25 && page.characterCount >= 1200) {
      cards.push({ type: 'tidy', page: target, difficulty: 'normal', count: 100, age });
      cards.push({ type: 'tidy', page: target, difficulty: 'challenge', count: 200, age });
    }
  }
  return cards;
}

export function drawGuildRound(
  id: string,
  day: string,
  random: () => number,
  options: {
    candidates: readonly GuildCard[];
    history?: readonly GuildHistoryEntry[];
    previous?: GuildRound;
  },
): GuildRound {
  const { candidates, history = [], previous } = options;
  if (!candidates.length) throw new Error('没有符合偏好的委托，请开启其他任务类型后再试');
  // Keep the same targeted note and the same exact template from occupying two slots.
  const chosen: GuildCard[] = [];
  for (const difficulty of ['light', 'challenge', 'preference'] as const) {
    let available = candidates.filter(
      (card) =>
        !chosen.some(
          (item) =>
            cardId(item) === cardId(card) || (!!card.page && card.page.id === item.page?.id),
        ),
    );
    if (difficulty !== 'preference') {
      const tier = available.filter((card) => card.difficulty === difficulty);
      if (tier.length) available = tier;
    }
    const fresh = available.filter((card) => !previous?.offerIds.includes(cardId(card)));
    if (fresh.length) available = fresh;
    if (difficulty === 'challenge') {
      const targeted = available.filter(
        (card) => card.page && !history.slice(-3).some((entry) => entry.id === varietyKey(card)),
      );
      const otherTypes = available.filter((card) => card.type !== chosen[0]?.type);
      if (targeted.length) available = targeted;
      else if (otherTypes.length) available = otherTypes;
    }
    if (!available.length) continue;
    const typeCounts = { todo: 0, write: 0, tidy: 0 };
    for (const card of available) typeCounts[card.type]++;
    const weighted = available.map((card) => {
      const affinity =
        difficulty === 'preference'
          ? 1 + 0.15 * Math.min(6, history.filter((entry) => entry.type === card.type).length)
          : 1;
      const recent = history.slice(-3).some((entry) => entry.id === varietyKey(card));
      // Normalize by type so a workspace with many pages does not swamp the other types.
      return { card, weight: (affinity * (recent ? 0.3 : 1)) / typeCounts[card.type] };
    });
    const total = weighted.reduce((result, item) => result + item.weight, 0);
    let ticket = random() * total;
    for (const item of weighted) {
      ticket -= item.weight;
      if (ticket < 0 || item === weighted.at(-1)) {
        chosen.push(item.card);
        break;
      }
    }
  }
  const offerIds = chosen.map(cardId);
  if (previous && offerIds.every((id) => previous.offerIds.includes(id)))
    throw new Error('目前没有新的可用委托，免费重抽次数已保留');
  return {
    id,
    day,
    cards: chosen.map((card) => ({ ...card, rewards: cardRewards(card) })),
    offerIds,
    skipped: [],
    rerolled: !!previous,
  };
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
    !round.offerIds.length ||
    round.offerIds.length > 3 ||
    new Set(round.offerIds).size !== round.offerIds.length ||
    !Array.isArray(round.skipped) ||
    new Set(round.skipped).size !== round.skipped.length ||
    !round.skipped.every((id) => round.offerIds?.includes(id))
  )
    throw new Error('进度文件格式不正确（guildRound）');
  if (round.cards === undefined) {
    if (
      round.offerIds.length !== pools.length ||
      !pools.every((pool, i) => pool.some((offer) => offer.id === round.offerIds?.[i]))
    )
      throw new Error('进度文件格式不正确（guildRound.offerIds）');
  } else if (
    !Array.isArray(round.cards) ||
    round.cards.length !== round.offerIds.length ||
    !round.cards.every((card, i) => validCard(card) && cardId(card) === round.offerIds?.[i])
  ) {
    throw new Error('进度文件格式不正确（guildRound.cards）');
  }
}

function validCard(card: GuildCard): boolean {
  if (!Array.isArray(card?.rewards)) return false;
  try {
    validateRewardSpecs(card.rewards);
  } catch {
    return false;
  }
  return (
    !!card &&
    guildTypes.includes(card.type) &&
    ['light', 'normal', 'challenge'].includes(card.difficulty) &&
    Number.isSafeInteger(card.count) &&
    card.count > 0 &&
    card.count <= 1000 &&
    [0, 1, 2].includes(card.age) &&
    (card.blocks === undefined || (card.type === 'tidy' && [1, 2, 3].includes(card.blocks))) &&
    (card.before === undefined ||
      (card.type === 'todo' && typeof card.before === 'string' && /^\d{14}$/.test(card.before))) &&
    (card.todos === undefined ||
      (card.type === 'todo' &&
        Array.isArray(card.todos) &&
        card.todos.length > 0 &&
        card.todos.length <= card.count &&
        card.todos.every(validTodo) &&
        new Set(card.todos.map(({ id }) => id)).size === card.todos.length)) &&
    (card.page === undefined ||
      (card.type !== 'todo' &&
        !!card.page &&
        typeof card.page.id === 'string' &&
        !!card.page.id &&
        typeof card.page.title === 'string' &&
        card.page.title.length <= 120))
  );
}

function validTodo(todo: unknown): todo is GuildTodo {
  if (!todo || typeof todo !== 'object' || Array.isArray(todo)) return false;
  const value = todo as Partial<GuildTodo>;
  return (
    typeof value.id === 'string' &&
    !!value.id &&
    typeof value.text === 'string' &&
    !!value.text &&
    value.text.length <= 160
  );
}

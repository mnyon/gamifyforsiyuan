import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canDrawGuildRound,
  cardRewards,
  drawGuildRound,
  guildCandidates,
  guildCard,
  guildOffer,
  validateGuildRound,
} from '../src/features/task/application/guildRound.js';
import { prepareGuildCommand } from '../src/features/task/application/guildCommands.js';
import {
  observeGuildTodos,
  widenGuildTodoRun,
} from '../src/features/task/application/observeGuildTodos.js';
import {
  completedGuildTypes,
  guildHistoryLimit,
} from '../src/features/task/domain/GuildProgress.js';
import { applyTaskObservation } from '../src/features/task/domain/objectives.js';
import { parseProgress } from '../src/features/progress/adapters/progressSchema.js';
import {
  calendarDay,
  newProgress,
  TodoProgress,
} from '../src/features/progress/domain/TodoProgress.js';
import { guildTaskKey, stageTaskUpdate } from '../src/features/task/adapters/TaskRewardQueue.js';
import type { PageCandidate, TextStats, TodoItem } from '../src/features/task/domain/types.js';

const oldTodo: TodoItem = {
  id: 'todo',
  status: 'open',
  text: 'todo',
  rootId: 'page',
  parentId: null,
  type: 'i',
  subtype: 't',
  markdown: '* [ ] todo',
  content: 'todo',
  created: '20250101000000',
  updated: null,
};
const shortPage: PageCandidate = {
  id: 'short',
  title: '留白',
  notebookId: 'book',
  path: '/留白',
  updated: '20240101000000',
  blockCount: 1,
  characterCount: 0,
  textOnly: true,
};

test('Todo offers include a jumpable preview of qualifying Todos', () => {
  const { context } = fixture();
  const aged = [
    {
      ...oldTodo,
      id: 'oldest',
      text: '  清理  旧文件 ',
      created: '20240101000000',
    },
    { ...oldTodo, id: 'older', text: '整理旧资料', created: '20250101000000' },
    { ...oldTodo, id: 'old', text: '归档旧项目', created: '20250501000000' },
  ];
  const candidates = guildCandidates(
    context.day,
    { write: false, tidy: false },
    [...aged, { ...oldTodo, id: 'newer', text: '最近的待办', created: '20261201000000' }],
    [],
  );
  const light = candidates.find((card) => card.type === 'todo' && card.difficulty === 'light');
  assert.deepEqual(light?.todos, [{ id: 'oldest', text: '清理 旧文件' }]);
  const challenge = candidates.find(
    (card) => card.type === 'todo' && card.difficulty === 'challenge',
  );
  assert.deepEqual(
    challenge?.todos?.map((todo) => todo.id),
    ['oldest', 'older', 'old'],
  );
  assert.ok(challenge?.todos?.every((todo) => todo.id !== 'newer'));

  const round = drawGuildRound('preview', context.day, () => 0, { candidates });
  const stored: unknown = JSON.parse(JSON.stringify(round));
  validateGuildRound(stored);
  const [first] = stored.cards ?? [];
  assert.ok(first);
  first.todos = [];
  assert.throws(() => validateGuildRound(stored), /guildRound\.cards/);
});

test('an aged guild task accepts a qualifying Todo outside the original list after confirmation', async () => {
  const { source, context } = fixture();
  const { round } = await prepareGuildCommand(source, {}, { kind: 'draw' }, context);
  const { run } = await prepareGuildCommand(
    source,
    { round },
    {
      kind: 'choose',
      roundId: round.id,
      offerId: round.offerIds[0],
    },
    context,
  );
  assert.ok(run?.objective.kind === 'complete-todos' && run.objective.by === 'workspace');
  const old = widenGuildTodoRun(
    {
      ...run,
      objective: { ...run.objective, by: 'block', candidateIds: ['todo'] },
    },
    round,
  );
  assert.deepEqual(old, run);
  const ordinary = new TodoProgress(newProgress(), () => 'ordinary');
  const alreadySpent = 'different-old-todo';
  ordinary.state.used[calendarDay(101)] = { [alreadySpent]: 'spent' };
  assert.equal(ordinary.localChange(alreadySpent, true, 101), false);
  const first = observeGuildTodos(run, {
    todos: [{ id: alreadySpent, done: true, created: '20250102000000' }],
    local: new Map([[alreadySpent, { at: 101, done: true }]]),
    previous: null,
    previousAt: 0,
    at: 102,
    confirmationMs: 60000,
  });
  assert.equal(first.completion, undefined);
  const stored = parseProgress(
    JSON.parse(
      JSON.stringify({
        ...ordinary.state,
        account: context.accountId,
        guildRound: round,
        taskRun: first,
      }),
    ),
  ).taskRun!;
  const verified = observeGuildTodos(stored, {
    todos: [
      { id: 'too-new', done: true, created: '20261201000000' },
      { id: alreadySpent, done: true, created: '20250102000000' },
    ],
    local: new Map([['too-new', { at: 101, done: true }]]),
    previous: null,
    previousAt: 0,
    at: 60101,
    confirmationMs: 60000,
  });
  assert.equal(verified.completion?.completedAt, 60101);
  assert.ok(verified.objective.kind === 'complete-todos');
  assert.deepEqual(verified.objective.matchedIds, [alreadySpent]);
  assert.equal(ordinary.state.rewards.length, 0);
});

function fixture() {
  let next = 0;
  const source = {
    async findTodos(): Promise<TodoItem[]> {
      return [oldTodo, { ...oldTodo, id: 'b' }, { ...oldTodo, id: 'c' }];
    },
    async findBlocks() {
      return [];
    },
    async findPages() {
      return [];
    },
    async getPageTextStats(): Promise<TextStats | null> {
      return null;
    },
    async findPageCandidates(): Promise<PageCandidate[]> {
      return [];
    },
  };
  const context = {
    accountId: 'player',
    day: '2026-12-03',
    id: () => `id-${++next}`,
    now: () => 100,
    random: () => 0,
  };
  return { source, context };
}

test('a local draw includes both writing and Todo when both are available', async () => {
  const { source, context } = fixture();
  source.findPageCandidates = async () => [shortPage, { ...shortPage, id: 'second' }];
  for (const random of [() => 0, () => 0.99]) {
    const { round } = await prepareGuildCommand(
      source,
      {},
      { kind: 'draw' },
      {
        ...context,
        accountId: null,
        random,
      },
    );
    assert.deepEqual(new Set(round.cards?.map((card) => card.type)), new Set(['todo', 'write']));
    assert.ok(round.cards?.every((card) => card.rewards === undefined));
  }
});

test('local trimming targets a substantial text note and shares the draw with writing and Todo', async () => {
  const { source, context } = fixture();
  const longPage = { ...shortPage, id: 'long', characterCount: 400, title: '长文' };
  source.findPageCandidates = async () => [
    { ...longPage, id: 'too-short', characterCount: 399 },
    { ...longPage, id: 'image', textOnly: false },
    { ...longPage, id: 'template', path: '/模板/长文' },
    longPage,
  ];
  const local = { ...context, accountId: null };
  for (const random of [0, 0.5, 0.99]) {
    const { round } = await prepareGuildCommand(
      source,
      {},
      { kind: 'draw' },
      { ...local, random: () => random },
    );
    assert.deepEqual(
      new Set(round.cards?.map(({ type }) => type)),
      new Set(['todo', 'write', 'tidy']),
    );
    assert.equal(round.cards?.find((card) => card.type === 'tidy')?.page?.id, longPage.id);
  }
  const { round } = await prepareGuildCommand(source, {}, { kind: 'draw' }, local);
  const tidyId = round.offerIds.find((id) => guildCard(round, id)?.type === 'tidy');
  assert.ok(tidyId);
  const offer = guildOffer(tidyId, round);
  assert.equal(offer?.title, '精简《长文》');
  assert.match(offer?.description ?? '', /净减 40 字/);
  assert.deepEqual(offer?.definition.objective, {
    kind: 'page-text-delta',
    pageId: longPage.id,
    direction: 'decrease',
    count: 40,
  });
  let characterCount = 399;
  source.getPageTextStats = async () => ({ characterCount, blockCount: 1 });
  const choose = { kind: 'choose', roundId: round.id, offerId: tidyId } as const;
  await assert.rejects(prepareGuildCommand(source, { round }, choose, local), /不满足领取条件/);
  characterCount = 400;
  const { run } = await prepareGuildCommand(source, { round }, choose, local);
  assert.equal(run?.objective.kind === 'page-text-delta' && run.objective.baseline, 400);
});

test('abandonment retains the round and skips one card; reroll is free once and survives reload', async () => {
  const { source, context } = fixture();
  const { round } = await prepareGuildCommand(source, {}, { kind: 'draw' }, context);
  assert.deepEqual(
    round.cards?.slice(0, 2).map((card) => card.difficulty),
    ['light', 'challenge'],
  );
  const todoId = round.offerIds[0];
  const writeId = round.offerIds[1];
  source.findTodos = async () => [];
  await assert.rejects(
    prepareGuildCommand(
      source,
      { round },
      { kind: 'choose', roundId: round.id, offerId: todoId },
      context,
    ),
    /不满足领取条件/,
  );
  const active = await prepareGuildCommand(
    source,
    { round },
    { kind: 'choose', roundId: round.id, offerId: writeId },
    context,
  );
  const state = parseProgress(
    JSON.parse(
      JSON.stringify({
        ...newProgress(),
        account: context.accountId,
        guildRound: active.round,
        taskRun: active.run,
      }),
    ),
  );
  assert.ok(state.taskRun);
  const abandoned = await prepareGuildCommand(
    source,
    { round: state.guildRound, run: state.taskRun },
    { kind: 'abandon', runId: state.taskRun.id },
    context,
  );
  assert.deepEqual(abandoned.round, { ...state.guildRound, skipped: [writeId] });
  assert.equal(abandoned.run, undefined);
  await assert.rejects(
    prepareGuildCommand(
      source,
      abandoned,
      { kind: 'choose', roundId: round.id, offerId: writeId },
      context,
    ),
    /不可领取/,
  );
  const rerolled = await prepareGuildCommand(
    source,
    abandoned,
    { kind: 'reroll', roundId: round.id },
    context,
  );
  assert.equal(rerolled.round.offerIds.length, 3);
  assert.ok(rerolled.round.offerIds.every((id) => !round.offerIds.includes(id)));
  const restored = JSON.parse(JSON.stringify(rerolled.round));
  validateGuildRound(restored);
  await assert.rejects(
    prepareGuildCommand(
      source,
      { round: restored },
      { kind: 'reroll', roundId: restored.id },
      context,
    ),
    /已用完/,
  );
  assert.equal(canDrawGuildRound(context.day, restored), false);
  assert.equal(canDrawGuildRound('2026-12-04', restored), true);
  assert.equal(canDrawGuildRound('2026-12-04', round, active.run), false);
  assert.ok(active.run);
  const completedRun = {
    ...active.run,
    completion: {
      accountId: active.run.accountId,
      taskRunId: active.run.id,
      completedAt: context.now(),
      rewards: active.run.rewards,
    },
  };
  assert.equal(canDrawGuildRound(context.day, round, completedRun), true);
  const redraw = await prepareGuildCommand(
    source,
    { round, run: completedRun },
    { kind: 'draw' },
    context,
  );
  assert.notEqual(redraw.round.id, round.id);
  assert.equal(redraw.run, undefined);
});

test('a workspace edit can complete a claimed task and restore reward and preference history together', async () => {
  const { source, context } = fixture();
  const { round } = await prepareGuildCommand(source, {}, { kind: 'draw' }, context);
  const { run } = await prepareGuildCommand(
    source,
    { round },
    { kind: 'choose', roundId: round.id, offerId: round.offerIds[1] },
    context,
  );
  assert.ok(run);
  const completed = applyTaskObservation(run, {
    kind: 'text-edit',
    id: 'edit',
    blockId: 'block',
    at: 101,
    inserted: 300,
    deleted: 0,
  });
  const next = stageTaskUpdate(
    { ...newProgress(), account: context.accountId, guildRound: round, taskRun: run },
    { key: guildTaskKey, run: completed },
  );
  const restored = parseProgress(JSON.parse(JSON.stringify(next)));
  assert.equal(restored.taskRuns?.[guildTaskKey]?.completion?.completedAt, 101);
  assert.equal(restored.taskRewards?.effects[0].remaining, 1);
  assert.equal(restored.rewards.length, 1);
  assert.equal(restored.guildHistory?.[0].type, 'write');
  assert.equal(restored.guildHistory?.[0].completedAt, 101);
});

test('guild marks carry legacy types beyond history eviction and count each type once', async () => {
  const { source, context } = fixture();
  const local = { ...context, accountId: null };
  source.findPageCandidates = async () => [{ ...shortPage, characterCount: 400 }];
  source.getPageTextStats = async () => ({ blockCount: 1, characterCount: 400 });
  const legacy = parseProgress({
    ...newProgress(),
    guildHistory: [
      { id: 'oldest', type: 'todo' },
      ...Array.from({ length: guildHistoryLimit - 1 }, (_, index) => ({
        id: `write-${index}`,
        type: 'write',
        completedAt: index,
      })),
    ],
  });
  assert.deepEqual(completedGuildTypes(legacy), ['todo', 'write']);
  const { round } = await prepareGuildCommand(source, {}, { kind: 'draw' }, local);
  const offerId = round.offerIds.find((id) => guildCard(round, id)?.type === 'tidy');
  assert.ok(offerId);
  const { run } = await prepareGuildCommand(
    source,
    { round },
    { kind: 'choose', roundId: round.id, offerId },
    local,
  );
  assert.ok(run);
  const completed = applyTaskObservation(run, {
    kind: 'page-stats',
    at: 101,
    stats: new Map([[shortPage.id, { characters: 360, blocks: 1 }]]),
  });
  const updated = stageTaskUpdate(
    { ...legacy, guildRound: round, taskRun: run },
    { key: guildTaskKey, run: completed },
  );
  const restored = parseProgress(JSON.parse(JSON.stringify(updated)));
  assert.equal(restored.guildHistory?.length, guildHistoryLimit);
  assert.equal(
    restored.guildHistory?.some(({ type }) => type === 'todo'),
    false,
  );
  assert.deepEqual(restored.guildCompletedTypes, ['todo', 'write', 'tidy']);
  assert.deepEqual(completedGuildTypes(restored), ['todo', 'write', 'tidy']);
  assert.deepEqual(stageTaskUpdate(restored, { key: guildTaskKey, run: completed }), restored);
  for (const guildCompletedTypes of [['todo', 'todo'], ['combat'], 'todo']) {
    assert.throws(() => parseProgress({ ...restored, guildCompletedTypes }), /guildCompletedTypes/);
  }
});

test('guild progress accepts undated legacy history and rejects invalid completion dates', () => {
  const legacy = { id: 'todo-1', type: 'todo' };
  assert.deepEqual(parseProgress({ ...newProgress(), guildHistory: [legacy] }).guildHistory, [
    legacy,
  ]);
  for (const completedAt of ['101', 8.65e15]) {
    assert.throws(
      () => parseProgress({ ...newProgress(), guildHistory: [{ ...legacy, completedAt }] }),
      /guildHistory/,
    );
  }
});

test('page offers respect type preference, classify candidates and preserve frozen rewards after reload', async () => {
  const { source, context } = fixture();
  source.findTodos = async () => {
    throw new Error('disabled Todo should not query');
  };
  source.findPageCandidates = async () => [
    shortPage,
    {
      ...shortPage,
      id: 'long',
      title: '长文',
      path: '/长文',
      blockCount: 40,
      characterCount: 2000,
    },
    { ...shortPage, id: 'image', textOnly: false },
    { ...shortPage, id: 'template', path: '/模板/空页' },
  ];
  const { round } = await prepareGuildCommand(
    source,
    { preferences: { todo: false } },
    { kind: 'draw' },
    context,
  );
  const restored = parseProgress(
    JSON.parse(JSON.stringify({ ...newProgress(), account: context.accountId, guildRound: round })),
  ).guildRound!;
  assert.ok(restored.cards?.every((card) => card.type !== 'todo'));
  const page = guildCard(restored, restored.offerIds[1]);
  assert.equal(page?.page?.id, shortPage.id);
  assert.equal(page?.age, 2);
  const bonus = cardRewards(page!)[1];
  assert.equal(bonus?.kind === 'timed-bonus-score' && bonus.maxBonusScores, 3);
  const candidates = guildCandidates(
    context.day,
    { todo: false },
    [],
    await source.findPageCandidates(),
  );
  assert.ok(candidates.some((card) => card.page?.id === 'long' && card.type === 'tidy'));
  assert.ok(candidates.every((card) => card.page?.id !== 'image' && card.page?.id !== 'template'));
  await assert.rejects(
    prepareGuildCommand(
      source,
      { round: restored },
      {
        kind: 'choose',
        roundId: restored.id,
        offerId: restored.offerIds[1],
      },
      context,
    ),
    /不满足领取条件/,
  );
});

test('recent completion preference changes only the third slot and retains diversity', () => {
  const { context } = fixture();
  const candidates = guildCandidates(
    context.day,
    undefined,
    [oldTodo, { ...oldTodo, id: 'b' }],
    [],
  );
  const counts = [false, true].map((preferred) => {
    let writeCards = 0,
      otherCards = 0;
    for (let i = 0; i < 100; i++) {
      const samples = [0, 0, (i + 0.5) / 100];
      const round = drawGuildRound('round', context.day, () => samples.shift()!, {
        candidates,
        history: preferred
          ? Array.from({ length: 6 }, () => ({ type: 'write', id: 'another-card' }))
          : [],
      });
      assert.deepEqual(
        round.cards?.slice(0, 2).map((card) => card.difficulty),
        ['light', 'challenge'],
      );
      if (round.cards?.[2].type === 'write') writeCards++;
      else otherCards++;
    }
    assert.ok(otherCards > 0);
    return writeCards;
  });
  assert.ok(counts[1] > counts[0]);
});

test('legacy offers retain their former reward and exhausted rerolls retain the free use', () => {
  const { context } = fixture();
  const legacy = {
    id: 'legacy',
    day: context.day,
    offerIds: ['todo-1', 'write-120', 'tidy-40'],
    skipped: [],
    rerolled: false,
  };
  validateGuildRound(legacy);
  assert.equal(guildOffer('write-120', legacy)?.definition.rewards[0].kind, 'timed-bonus-score');
  const candidates = guildCandidates(context.day, { write: false, tidy: false }, [oldTodo], []);
  const previous = drawGuildRound('one', context.day, () => 0, { candidates });
  assert.throws(
    () => drawGuildRound('two', context.day, () => 0, { candidates, previous }),
    /次数已保留/,
  );
  assert.equal(previous.rerolled, false);
});

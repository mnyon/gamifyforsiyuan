import {
  canDrawGuildRound,
  drawGuildRound,
  guildCandidates,
  guildOffer,
  guildTypesEnabled,
  localGuildPreferences,
  minimumLocalTidyCharacters,
} from './guildRound.js';
import type { GuildCommand, GuildPreferences, GuildRound } from './guildRound.js';
import type { TaskSource } from './ports.js';
import { startTask } from './runTask.js';
import type { GuildHistoryEntry } from '../domain/GuildProgress.js';
import type { TaskRun } from '../domain/objectives.js';

export async function prepareGuildCommand(
  source: Parameters<typeof startTask>[0] & Pick<TaskSource, 'findPageCandidates'>,
  snapshot: {
    round?: GuildRound;
    run?: TaskRun;
    preferences?: GuildPreferences;
    history?: readonly GuildHistoryEntry[];
  },
  command: Exclude<GuildCommand, { kind: 'prefer' }>,
  context: {
    accountId: string | null;
    day: string;
    now: () => number;
    id: () => string;
    random: () => number;
  },
): Promise<{ round: GuildRound; run?: TaskRun }> {
  const { round, run, preferences, history } = snapshot;
  const { accountId, day, now, id, random } = context;
  const draw = async (previous?: GuildRound) => {
    const local = previous ? previous.local : accountId === null ? true : undefined;
    const drawPreferences = local ? localGuildPreferences : preferences;
    const types = guildTypesEnabled(drawPreferences);
    const [todos, pages] = await Promise.all([
      types.includes('todo')
        ? source.findTodos({ status: 'open', limit: 10, order: 'oldest' })
        : [],
      types.some((type) => type !== 'todo') ? source.findPageCandidates() : [],
    ]);
    return {
      round: drawGuildRound(id(), day, random, {
        candidates: guildCandidates(day, drawPreferences, todos, pages, { local }),
        local,
        previous,
        history,
      }),
    };
  };
  if (command.kind === 'draw') {
    if (!canDrawGuildRound(day, round, run))
      throw new Error(run && !run.completion ? '请先完成或放弃当前委托' : '今天的委托已抽取');
    return draw();
  }
  if (!round) throw new Error('委托已变更，请重新查看');
  if (command.kind === 'abandon') {
    if (!run || run.id !== command.runId || run.completion) throw new Error('当前任务已变更');
    return { round: { ...round, skipped: [...round.skipped, run.definitionId] } };
  }
  if (round.id !== command.roundId || run || round.day !== day)
    throw new Error('委托已变更，请重新查看');
  if (!round.local && accountId === null) throw new Error('请连接 Habitica 后领取或重抽本轮委托');
  if (command.kind === 'reroll') {
    if (round.rerolled) throw new Error('本轮免费重抽已用完');
    return draw(round);
  }
  const offer = guildOffer(command.offerId, round);
  if (!offer || !round.offerIds.includes(offer.id) || round.skipped.includes(offer.id))
    throw new Error('此任务已不可领取');
  const started = await startTask(source, offer.definition, {
    accountId: round.local ? null : accountId,
    id: id(),
    startedAt: now(),
  });
  if (
    !started ||
    (round.local &&
      started.objective.kind === 'page-text-delta' &&
      started.objective.direction === 'decrease' &&
      started.objective.baseline < minimumLocalTidyCharacters)
  )
    throw new Error('任务目标已不满足领取条件，请选择其他委托或重抽');
  const acceptedAt = Math.max(started.startedAt, now());
  return { round, run: { ...started, startedAt: acceptedAt, observedAt: acceptedAt } };
}

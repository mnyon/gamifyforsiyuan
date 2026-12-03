import { canDrawGuildRound, drawGuildRound, guildOffer } from './guildRound.js';
import type { GuildCommand, GuildRound } from './guildRound.js';
import { startTask } from './runTask.js';
import type { TaskRun } from '../domain/objectives.js';

export async function prepareGuildCommand(
  source: Parameters<typeof startTask>[0],
  snapshot: { round?: GuildRound; run?: TaskRun },
  command: GuildCommand,
  context: {
    accountId: string;
    day: string;
    now: () => number;
    id: () => string;
    random: () => number;
  },
): Promise<{ round: GuildRound; run?: TaskRun }> {
  const { round, run } = snapshot;
  const { accountId, day, now, id, random } = context;
  if (command.kind === 'draw') {
    if (!canDrawGuildRound(day, round, run)) throw new Error('今天的委托已抽取');
    return { round: drawGuildRound(id(), day, random) };
  }
  if (!round) throw new Error('委托已变更，请重新查看');
  if (command.kind === 'abandon') {
    if (!run || run.id !== command.runId || run.completion) throw new Error('当前任务已变更');
    return { round: { ...round, skipped: [...round.skipped, run.definitionId] } };
  }
  if (round.id !== command.roundId || run || round.day !== day)
    throw new Error('委托已变更，请重新查看');
  if (command.kind === 'reroll') {
    if (round.rerolled) throw new Error('本轮免费重抽已用完');
    return { round: drawGuildRound(id(), day, random, round) };
  }
  const offer = guildOffer(command.offerId);
  if (!offer || !round.offerIds.includes(offer.id) || round.skipped.includes(offer.id))
    throw new Error('此任务已不可领取');
  const started = await startTask(source, offer.definition, {
    accountId,
    id: id(),
    startedAt: now(),
  });
  if (!started) throw new Error('符合条件的待办不足，请选择其他委托或重抽');
  const acceptedAt = Math.max(started.startedAt, now());
  return { round, run: { ...started, startedAt: acceptedAt, observedAt: acceptedAt } };
}

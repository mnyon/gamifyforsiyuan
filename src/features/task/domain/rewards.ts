export const bonusActivities = ['text-edit', 'todo-complete'] as const;
export type BonusActivity = (typeof bonusActivities)[number];

export type RewardSpec =
  | { kind: 'habitica-score'; count: 1 }
  | {
      kind: 'timed-bonus-score';
      durationMs: number;
      appliesTo: readonly [BonusActivity, ...BonusActivity[]];
      maxBonusScores: number;
    };

export interface TaskCompletion {
  accountId: string | null;
  taskRunId: string;
  completedAt: number;
  rewards: readonly RewardSpec[];
}

export type RewardSpecs = readonly [RewardSpec, ...RewardSpec[]];

export function validateRewardSpecs(rewards: readonly RewardSpec[]): void {
  if (!rewards.length || rewards.filter((reward) => reward.kind === 'habitica-score').length > 1)
    throw new Error('任务奖励配置不正确');
  for (const reward of rewards) {
    if (reward.kind === 'habitica-score' && reward.count === 1) continue;
    if (
      reward.kind !== 'timed-bonus-score' ||
      !Number.isSafeInteger(reward.durationMs) ||
      reward.durationMs <= 0 ||
      !Number.isSafeInteger(reward.maxBonusScores) ||
      reward.maxBonusScores <= 0 ||
      !reward.appliesTo.length ||
      !reward.appliesTo.every((activity) => bonusActivities.includes(activity))
    )
      throw new Error('任务奖励配置不正确');
  }
}

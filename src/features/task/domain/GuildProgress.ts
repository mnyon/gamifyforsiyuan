export const guildTypes = ['todo', 'write', 'tidy'] as const;
export type GuildType = (typeof guildTypes)[number];

export interface GuildHistoryEntry {
  id: string;
  type: GuildType;
  completedAt?: number;
}
export const guildHistoryLimit = 12;

export interface GuildProgress {
  guildHistory?: readonly GuildHistoryEntry[];
  guildCompletedTypes?: readonly GuildType[];
}

/** Keep permanent marks and count older completions still present in recent history. */
export function completedGuildTypes(
  progress: GuildProgress,
  newlyCompleted?: GuildType,
): GuildType[] {
  const completed = new Set(progress.guildCompletedTypes);
  for (const entry of progress.guildHistory ?? []) completed.add(entry.type);
  if (newlyCompleted !== undefined) completed.add(newlyCompleted);
  return guildTypes.filter((type) => completed.has(type));
}

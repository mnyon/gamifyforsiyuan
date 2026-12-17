export interface TaskRunsContainer {
  taskRuns?: Record<string, unknown>;
}

/** Removes retired map-story task runs while preserving guild and other task sources. */
export function retireStoryTaskRuns<T extends TaskRunsContainer>(
  state: T,
): { state: T; changed: boolean } {
  if (!state.taskRuns) return { state, changed: false };
  const entries = Object.entries(state.taskRuns);
  const kept = entries.filter(([key]) => !key.startsWith('story:'));
  if (kept.length === entries.length) return { state, changed: false };
  if (kept.length)
    return { state: { ...state, taskRuns: Object.fromEntries(kept) }, changed: true };
  const next = { ...state };
  delete next.taskRuns;
  return { state: next, changed: true };
}

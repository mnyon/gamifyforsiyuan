import type { StoryProgress } from '../domain/StoryProgress.js';

export function parseStoryProgress(value: unknown): StoryProgress {
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('completedConversations' in value) ||
    !Array.isArray(value.completedConversations) ||
    !value.completedConversations.every((id: unknown) => typeof id === 'string' && !!id)
  )
    throw new Error('故事记录格式不正确。');
  return { completedConversations: value.completedConversations };
}

export function storyProgressDocument(progress: StoryProgress): StoryProgress & { version: 1 } {
  return { version: 1, ...progress };
}

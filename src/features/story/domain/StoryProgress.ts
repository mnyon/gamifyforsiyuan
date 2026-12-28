export interface StoryProgress {
  completedConversations: readonly string[];
}

export const EMPTY_STORY_PROGRESS: StoryProgress = { completedConversations: [] };

export function completeConversation(
  progress: StoryProgress,
  conversationId: string,
): StoryProgress {
  if (progress.completedConversations.includes(conversationId)) return progress;
  return {
    completedConversations: [...progress.completedConversations, conversationId],
  };
}

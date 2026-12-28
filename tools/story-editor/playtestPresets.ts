import type { StoryContent } from '../../src/features/story/application/StoryContent.js';
import { EMPTY_STORY_PROGRESS } from '../../src/features/story/domain/StoryProgress.js';

export const playtestPresets = new Map([
  ['fresh', '刚到咖啡屋'],
  ['reunion', '已完成窗边常客的交谈'],
]);

export function playtestProgress(content: StoryContent, preset: string) {
  if (preset !== 'reunion') return EMPTY_STORY_PROGRESS;
  return { ...EMPTY_STORY_PROGRESS, completedConversations: [content.cafe.reunion.afterDialogue] };
}

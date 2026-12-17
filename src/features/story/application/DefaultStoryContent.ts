import defaultStory from './defaultStory.json';
import { parseStoryContent } from './ParseStoryContent.js';

export const DEFAULT_STORY_CONTENT = parseStoryContent(defaultStory);

import { Story, type StoryStore } from '../../src/features/story/application/Story.js';
import type {
  StoryContent,
  StoryGuildCompletion,
} from '../../src/features/story/application/StoryContent.js';
import { EMPTY_STORY_PROGRESS } from '../../src/features/story/domain/StoryProgress.js';
import { StoryRoom } from '../../src/features/story/presentation/StoryRoom.js';
import roomStyles from '../../src/features/story/presentation/story.css';
import { action, element } from './form.js';
import { playtestProgress } from './playtestPresets.js';

/** Reuses the running story and café with an in-memory store. */
export class Playtest {
  private progress = EMPTY_STORY_PROGRESS;
  private readonly store: StoryStore = {
    read: () => this.progress,
    update: async (change) => {
      this.progress = change(this.progress);
    },
  };
  private readonly root: ShadowRoot;
  private room?: StoryRoom;

  constructor(host: HTMLElement) {
    this.root = host.attachShadow({ mode: 'open' });
    this.root.append(element('style', roomStyles + '\n.story-lamp { display: none; }'));
  }

  reset(content: StoryContent, preset: string): void {
    this.room?.destroy();
    this.progress = playtestProgress(content, preset);
  }

  open(content: StoryContent, guildCompletedTypes: readonly StoryGuildCompletion[]): void {
    this.room?.destroy();
    const story = new Story(this.store, content, () => ({
      guildCommissionCompleted: guildCompletedTypes.length > 0,
      guildCompletedTypes,
    }));
    this.room = new StoryRoom(this.root, story);
    this.room.open();
  }
}

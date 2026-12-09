import {
  Story,
  type StoryMapEncounter,
  type StoryStore,
} from '../../src/features/story/application/Story.js';
import type { StoryContent } from '../../src/features/story/application/StoryContent.js';
import { EMPTY_STORY_PROGRESS } from '../../src/features/story/domain/StoryProgress.js';
import { storyImage } from '../../src/features/story/presentation/StoryArt.js';
import { StoryRoom } from '../../src/features/story/presentation/StoryRoom.js';
import roomStyles from '../../src/features/story/presentation/story.css';
import { action, element } from './form.js';

const locations = [
  {
    pageId: 'sample-1',
    regionId: 'sample',
    title: '雨天读书笔记',
    incomingReferences: 4,
    childCount: 0,
  },
  {
    pageId: 'sample-2',
    regionId: 'sample',
    title: '待整理的书摘',
    incomingReferences: 1,
    childCount: 3,
  },
];

/** Reuses the running story and cafe, with fictional locations and an in-memory store. */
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
  private map: HTMLElement;

  constructor(host: HTMLElement, map: HTMLElement) {
    this.root = host.attachShadow({ mode: 'open' });
    this.root.append(element('style', roomStyles + '\n.story-lamp { display: none; }'));
    this.map = map;
  }

  async reset(content: StoryContent, preset: string): Promise<void> {
    this.progress = EMPTY_STORY_PROGRESS;
    if (preset === 'reunion') {
      this.progress = {
        ...this.progress,
        completedConversations: [content.cafe.reunion.afterDialogue],
      };
    }
    const story = new Story(this.store, content);
    for (const encounter of story.map(locations)) {
      const selected =
        preset === 'all' ||
        (encounter.visitor === 'map-visitor' && (preset === 'met' || preset === 'reported')) ||
        (encounter.visitor === 'trail-partner' &&
          (preset === 'partner-met' || preset === 'partner-reported'));
      if (!selected) continue;
      await story.select(encounter, encounter.anchor.pageId);
      const progress = this.progress.encounters[encounter.visitor];
      if (progress && (preset === 'reported' || preset === 'partner-reported'))
        this.progress = {
          ...this.progress,
          encounters: {
            ...this.progress.encounters,
            [encounter.visitor]: { ...progress, reported: true },
          },
        };
    }
    this.showMap(content);
  }

  open(content: StoryContent): void {
    this.room?.destroy();
    this.room = new StoryRoom(this.root, new Story(this.store, content));
    this.room.open();
  }

  showMap(content?: StoryContent): void {
    this.map.replaceChildren();
    if (!content) {
      this.map.append(element('p', '请先修正草稿，再试玩。'));
      return;
    }
    const story = new Story(this.store, content);
    for (const encounter of story.map(locations)) this.showEncounter(story, content, encounter);
  }

  private showEncounter(story: Story, content: StoryContent, encounter: StoryMapEncounter): void {
    const group = element('section');
    group.setAttribute('aria-label', encounter.label);
    const line = element('p', encounter.selected ? encounter.recalled : encounter.introduction);
    group.append(storyImage(encounter.avatar, ''), line);
    this.map.append(group);
    if (encounter.selected) return;
    const label = element('label', '选一篇起点笔记');
    const notes = element('select');
    for (const note of encounter.pages) notes.add(new Option(note.title, note.pageId));
    label.append(notes);
    const confirm = action('就从这页开始', () => {
      confirm.disabled = true;
      void story
        .select(encounter, notes.value)
        .then(() => {
          line.textContent = encounter.confirmed;
          label.remove();
          confirm.remove();
        })
        .catch(() => this.showMap(content));
    });
    group.append(label, confirm);
  }
}

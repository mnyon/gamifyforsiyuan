import {
  Story,
  type StoryMapEncounter,
  type StoryStore,
} from '../../src/features/story/application/Story.js';
import type {
  StoryContent,
  StoryGuildCompletion,
} from '../../src/features/story/application/StoryContent.js';
import { EMPTY_STORY_PROGRESS } from '../../src/features/story/domain/StoryProgress.js';
import { storyImage } from '../../src/features/story/presentation/StoryArt.js';
import { StoryRoom } from '../../src/features/story/presentation/StoryRoom.js';
import roomStyles from '../../src/features/story/presentation/story.css';
import { action, element } from './form.js';
import { playtestLocations as locations, playtestProgress } from './playtestPresets.js';
import rainyCafeStyles from './rainyCafe.css';
import { rainyCafeContent, type RainyCafeGuest } from './rainyCafeGuests.js';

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
    this.root.append(
      element('style', roomStyles + '\n.story-lamp { display: none; }\n' + rainyCafeStyles),
    );
    this.map = map;
  }

  reset(content: StoryContent, preset: string): void {
    this.room?.destroy();
    this.progress = playtestProgress(content, locations, preset);
    this.showMap(content);
  }

  open(content: StoryContent, guildCompletedTypes: readonly StoryGuildCompletion[]): void {
    this.room?.destroy();
    const story = new Story(this.store, content, () => ({
      guildCommissionCompleted: guildCompletedTypes.length > 0,
      guildCompletedTypes,
    }));
    this.room = new StoryRoom(this.root, story, {
      onReport: () => this.showMap(content),
    });
    this.room.open();
  }

  openRainyCafe(content: StoryContent, guest: RainyCafeGuest): void {
    this.room?.destroy();
    let progress = EMPTY_STORY_PROGRESS;
    const story = new Story(
      {
        read: () => progress,
        update: async (change) => {
          progress = change(progress);
        },
      },
      rainyCafeContent(content, guest),
    );
    this.room = new StoryRoom(this.root, story, {
      roomClass: 'rainy-cafe-preview',
      talk: (id) => story.talkReading(id),
      resolveCafe: async () => ({
        slotKey: 'rainy-cafe-preview',
        selectedAt: 0,
        characterId: guest.id,
        item: null,
        forced: false,
      }),
    });
    void this.room.open();
  }

  showMap(content?: StoryContent): void {
    this.map.replaceChildren();
    if (!content) {
      this.map.append(element('p', '请先修正草稿，再试玩。'));
      return;
    }
    const story = new Story(this.store, content);
    for (const encounter of story.map(locations)) this.showEncounter(story, content, encounter);
    for (const { page, speaker, text } of story.mapRevisits(locations)) {
      const revisit = element('details');
      revisit.append(element('summary', `重访「${page.title}」的旧约定`));
      if (speaker) revisit.append(element('strong', speaker));
      revisit.append(element('p', text));
      this.map.append(revisit);
    }
  }

  private showEncounter(story: Story, content: StoryContent, encounter: StoryMapEncounter): void {
    const group = element('section');
    group.setAttribute('aria-label', encounter.label);
    const line = element(
      'p',
      encounter.startingPage ? (encounter.completed ?? encounter.recalled) : encounter.introduction,
    );
    group.append(storyImage(encounter.avatar, ''));
    if (encounter.name) group.append(element('strong', encounter.name));
    const invitation =
      encounter.followUpId && !encounter.startingPage ? element('p', '新约定') : undefined;
    if (invitation) group.append(invitation);
    group.append(line);
    if (encounter.agreement) group.append(element('p', encounter.agreement));
    this.map.append(group);
    const showStartingPage = (title: string) => group.append(element('p', `起点笔记「${title}」`));
    if (encounter.startingPage) {
      showStartingPage(encounter.startingPage.title || '未命名笔记');
      return;
    }
    const label = element('label', '选一篇起点笔记');
    const notes = element('select');
    for (const note of encounter.pages) notes.add(new Option(note.title, note.pageId));
    label.append(notes);
    const confirm = action('就从这页开始', () => {
      const page = encounter.pages.find(({ pageId }) => pageId === notes.value);
      if (!page) return;
      confirm.disabled = true;
      void story
        .select(encounter, page.pageId)
        .then(() => {
          line.textContent = encounter.confirmed;
          invitation?.remove();
          label.remove();
          confirm.remove();
          showStartingPage(page.title);
        })
        .catch(() => this.showMap(content));
    });
    group.append(label, confirm);
  }
}

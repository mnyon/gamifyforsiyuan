import {
  chooseStartingPage,
  completeConversation,
  findEncounter,
  mapVisitorIds,
  reportTidying,
  visitorStage,
  type StoryEncounter,
  type StoryLocation,
  type MapVisitorId,
  type StoryProgress,
} from '../domain/StoryProgress.js';
import type {
  MapVisitorContent,
  StoryContent,
  StoryDialogue,
  StoryGuest,
  StoryRoomView,
} from './StoryContent.js';

export interface StoryStore {
  read(): StoryProgress;
  update(change: (current: StoryProgress) => StoryProgress): Promise<void>;
}

export interface StoryMapEncounter extends StoryEncounter {
  selected: boolean;
  avatar: string;
  label: string;
  introduction: string;
  recalled: string;
  confirmed: string;
}

export class Story {
  constructor(
    private readonly store: StoryStore,
    private readonly content: StoryContent,
  ) {}

  map(locations: readonly StoryLocation[]): StoryMapEncounter[] {
    const { encounters } = this.store.read();
    const result: StoryMapEncounter[] = [];
    for (const visitor of mapVisitorIds) {
      const progress = encounters[visitor];
      const encounter = findEncounter(visitor, locations, progress);
      if (!encounter) continue;
      const { avatar, label, nearby, recalled, confirmed } = this.mapVisitor(visitor).map;
      result.push({
        ...encounter,
        selected: !!progress,
        avatar,
        label,
        introduction: nearby.replaceAll('{title}', () => encounter.anchor.title || '这篇笔记'),
        recalled,
        confirmed,
      });
    }
    return result;
  }

  select(encounter: StoryEncounter, pageId: string): Promise<void> {
    return this.store.update((current) => {
      const previous = current.encounters[encounter.visitor];
      const next = chooseStartingPage(previous, encounter, pageId);
      return next === previous
        ? current
        : { ...current, encounters: { ...current.encounters, [encounter.visitor]: next } };
    });
  }

  room(): StoryRoomView {
    const progress = this.store.read();
    const { cafe } = this.content;
    const reunion = this.cafeReunion(progress);
    const regular: StoryGuest = { ...cafe.regular, id: 'cafe-regular' };
    const guests: StoryGuest[] = [
      reunion ? { ...regular, art: { ...regular.art, asset: reunion.sprite } } : regular,
    ];
    for (const id of mapVisitorIds) {
      if (progress.encounters[id]) guests.push({ ...this.mapVisitor(id).guest, id });
    }
    return { background: cafe.background, guests, props: reunion?.props ?? [] };
  }

  talk(guest: StoryGuest['id']): StoryDialogue | undefined {
    const progress = this.store.read();
    if (guest === 'cafe-regular')
      return this.dialogueById(
        this.cafeReunion(progress)?.dialogue ?? this.content.cafe.firstDialogue,
      );
    const stage = visitorStage(progress.encounters[guest]);
    return stage === 'empty'
      ? undefined
      : this.dialogueById(this.mapVisitor(guest).dialogues[stage]);
  }

  async choose(
    guest: StoryGuest['id'],
    dialogueId: string,
    choiceId: string,
  ): Promise<StoryDialogue> {
    const choice = this.dialogueById(dialogueId).choices.find((entry) => entry.id === choiceId);
    if (!choice) throw new Error('找不到这条交谈选项。');
    const response = this.dialogueById(choice.target);
    if (choice.kind === 'remember-dialogue') {
      await this.store.update((progress) => completeConversation(progress, dialogueId));
    }
    if (choice.kind === 'report-tidying') {
      if (guest === 'cafe-regular') throw new Error('请向一起选起点的伙伴回报。');
      await this.store.update((progress) => {
        const previous = progress.encounters[guest];
        const encounter = reportTidying(previous);
        return encounter === previous
          ? progress
          : { ...progress, encounters: { ...progress.encounters, [guest]: encounter } };
      });
    }
    return response;
  }

  private mapVisitor(visitor: MapVisitorId): MapVisitorContent {
    return visitor === 'map-visitor' ? this.content.sheep : this.content.partner;
  }

  private dialogueById(id: string): StoryDialogue {
    const dialogue = this.content.dialogues.find((candidate) => candidate.id === id);
    if (!dialogue) throw new Error('找不到这段交谈。');
    return dialogue;
  }

  private cafeReunion(progress: StoryProgress) {
    const reunion = this.content.cafe.reunion;
    return progress.completedConversations.includes(reunion.afterDialogue) ? reunion : undefined;
  }
}

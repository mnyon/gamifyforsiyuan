import { completeConversation, type StoryProgress } from '../domain/StoryProgress.js';
import type { CafePresence } from '../domain/ReadingPresence.js';
import { dayPeriods } from '../domain/ReadingSchedule.js';
import {
  storyGuildCompletions,
  type StoryContent,
  type StoryConversation,
  type StoryDialogue,
  type StoryGuest,
  type StoryRoomFacts,
  type StoryRoomView,
  type ReadingCharacterVisuals,
  storyLayerAt,
  storyLayerVisual,
} from './StoryContent.js';

export interface StoryStore {
  read(): StoryProgress;
  update(change: (current: StoryProgress) => StoryProgress): Promise<void>;
}

export class Story {
  private readonly dialogues: ReadonlyMap<string, StoryDialogue>;

  constructor(
    private readonly store: StoryStore,
    private readonly content: StoryContent,
    private readonly readRoomFacts?: () => StoryRoomFacts,
  ) {
    this.dialogues = new Map(content.dialogues.map((dialogue) => [dialogue.id, dialogue]));
  }

  room(presence?: CafePresence): StoryRoomView {
    const progress = this.store.read();
    const { cafe } = this.content;
    const reunion = this.cafeReunion(progress);
    const guildNote = this.readRoomFacts?.().guildCommissionCompleted ? cafe.guildNote : undefined;
    const regular: StoryGuest = { ...cafe.regular, id: 'cafe-regular' };
    const guest = reunion
      ? { ...regular, art: storyLayerAt(regular.art, reunion.sprite) }
      : regular;
    if (presence) return { background: cafe.background, guests: [guest], props: [] };
    return {
      background: cafe.background,
      guests: [guest],
      props: reunion?.props ?? [],
      note: guildNote,
    };
  }

  async enterReadingRoom(presence: CafePresence): Promise<StoryRoomView> {
    const view = this.room(presence);
    const note = this.content.cafe.reunionNote;
    if (!note || !this.cafeReunion(this.store.read())) return view;
    const visitId = 'cafe-reunion-note-visit';
    const isDue = (progress: StoryProgress) =>
      progress.completedConversations.includes(note.afterDialogue) &&
      !progress.completedConversations.includes(visitId);
    if (!isDue(this.store.read())) return view;
    let showNote = false;
    await this.store.update((progress) => {
      showNote = isDue(progress);
      return showNote ? completeConversation(progress, visitId) : progress;
    });
    return showNote ? { ...view, guests: [], narration: note.narration ?? note.text } : view;
  }

  async rememberReadingDialogue(dialogue: StoryConversation): Promise<void> {
    const cafe = this.content.cafe;
    const id =
      dialogue.rememberAfterLastLine ??
      (dialogue.id === cafe.reunionNote?.afterDialogue ||
      dialogue.id === cafe.writingTopic?.dialogue
        ? dialogue.id
        : undefined);
    if (!id || this.store.read().completedConversations.includes(id)) return;
    await this.store.update((progress) => completeConversation(progress, id));
  }

  talk(guest: StoryGuest['id']): StoryConversation | undefined {
    const progress = this.store.read();
    const guildTopics = this.guildTopicsFor(guest);
    return {
      ...this.dialogueById(this.cafeReunion(progress)?.dialogue ?? this.content.cafe.firstDialogue),
      guildTopics,
    };
  }

  talkReading(guest: StoryGuest['id'], presence?: CafePresence): StoryConversation | undefined {
    const guildTopics = this.guildTopicsFor(guest);
    const { cafe } = this.content;
    const progress = this.store.read();
    const reunion = this.cafeReunion(progress);
    const dialogueId =
      presence?.forced && cafe.interruptDialogue
        ? cafe.interruptDialogue
        : reunion
          ? (this.reunionDialogueFor(presence) ?? reunion.dialogue)
          : cafe.firstDialogue;
    const dialogue = this.dialogueById(dialogueId);
    const acknowledgement =
      presence?.regularMapReadingOpened &&
      cafe.readAcknowledgement &&
      !progress.completedConversations.includes(cafe.readAcknowledgement)
        ? this.dialogueById(cafe.readAcknowledgement)
        : undefined;
    const writing = cafe.writingTopic;
    return {
      ...dialogue,
      ...(acknowledgement && {
        lines: [...dialogue.lines, ...acknowledgement.lines],
        rememberAfterLastLine: acknowledgement.id,
      }),
      ...(presence?.hasRecentWriting &&
        writing &&
        !progress.completedConversations.includes(writing.dialogue) && {
          writingTopic: { label: writing.label, dialogue: this.dialogueById(writing.dialogue) },
        }),
      guildTopics,
    };
  }

  readingCharacters(): ReadingCharacterVisuals {
    const regularName = this.content.cafe.regular.name ?? '少女';
    return {
      'cafe-regular': {
        name: regularName,
        avatar:
          this.content.cafe.regular.mapAvatar ?? storyLayerVisual(this.content.cafe.regular.art),
        label: `查看${regularName}`,
        firstReadingLine: this.content.cafe.firstMapReadingLine,
      },
    };
  }

  chooseGuildTopic(dialogueId: string, choiceId: string): StoryDialogue {
    const choice = this.dialogueById(dialogueId).choices.find((entry) => entry.id === choiceId);
    if (choice?.kind !== 'open-dialogue') throw new Error('这条话题选项暂时不可用。');
    return this.dialogueById(choice.target);
  }

  async choose(dialogueId: string, choiceId: string): Promise<StoryConversation> {
    const choice = this.dialogueById(dialogueId).choices.find((entry) => entry.id === choiceId);
    if (!choice) throw new Error('找不到这条交谈选项。');
    const response = this.dialogueById(choice.target);
    if (choice.kind === 'remember-dialogue') {
      await this.store.update((progress) => completeConversation(progress, dialogueId));
    }
    return response;
  }

  private guildTopicsFor(guest: StoryGuest['id']): NonNullable<StoryConversation['guildTopics']> {
    const completed = this.readRoomFacts?.().guildCompletedTypes ?? [];
    return storyGuildCompletions.flatMap((type) => {
      const topics = this.content.cafe.guildTopics?.[type] ?? [];
      return topics
        .filter((topic) => topic.guest === guest && completed.includes(type))
        .map((topic) => ({ label: topic.label, dialogue: this.dialogueById(topic.dialogue) }));
    });
  }

  /** Period-specific reunion dialogue; the slot key carries the frozen day period. */
  private reunionDialogueFor(presence?: CafePresence): string | undefined {
    const period = dayPeriods.find((candidate) => presence?.slotKey.endsWith(`:${candidate}`));
    const mapped = period ? this.content.cafe.reunionByPeriod?.[period] : undefined;
    return mapped && this.dialogues.has(mapped) ? mapped : undefined;
  }

  private dialogueById(id: string): StoryDialogue {
    const dialogue = this.dialogues.get(id);
    if (!dialogue) throw new Error('找不到这段交谈。');
    return dialogue;
  }

  private cafeReunion(progress: StoryProgress) {
    const reunion = this.content.cafe.reunion;
    return progress.completedConversations.includes(reunion.afterDialogue) ? reunion : undefined;
  }
}

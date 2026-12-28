import {
  chooseStartingPage,
  completeConversation,
  findEncounter,
  followUpProgress,
  mapVisitorIds,
  recordEncounter,
  reportTidying,
  visitorStage,
  type StoryEncounter,
  type StoryLocation,
  type MapEncounterProgress,
  type MapVisitorId,
  type MapVisitorProgress,
  type StoryProgress,
} from '../domain/StoryProgress.js';
import type { CafePresence } from '../domain/ReadingPresence.js';
import { dayPeriods } from '../domain/ReadingSchedule.js';
import {
  reachableDialogues,
  storyGuildCompletions,
  type MapVisitorContent,
  type StoryContent,
  type StoryConversation,
  type StoryDialogue,
  type StoryFollowUp,
  type StoryGuest,
  type StoryRoomFacts,
  type StoryRoomView,
  type StoryVisual,
  type ReadingCharacterVisuals,
  storyLayerAt,
  storyLayerVisual,
} from './StoryContent.js';

export interface StoryStore {
  read(): StoryProgress;
  update(change: (current: StoryProgress) => StoryProgress): Promise<void>;
}

export interface StoryStartingPage {
  pageId: string;
  title?: string;
}

export interface StoryMapEncounter extends StoryEncounter {
  startingPage?: StoryStartingPage;
  agreement?: string;
  completed?: string;
  avatar: StoryVisual;
  label: string;
  name?: string;
  introduction: string;
  recalled: string;
  confirmed: string;
}

export interface StoryMapRevisit {
  page: StoryLocation;
  speaker?: string;
  text: string;
}

function currentFollowUp(content: MapVisitorContent, progress: MapVisitorProgress | undefined) {
  if (!progress?.reported) return undefined;
  let previous: MapEncounterProgress = progress;
  let current:
    | { content: StoryFollowUp; progress?: MapEncounterProgress; previous: MapEncounterProgress }
    | undefined;
  for (const followUp of content.followUps ?? []) {
    const next = followUpProgress(progress, followUp.id);
    current = { content: followUp, progress: next, previous };
    if (!next?.reported) return current;
    previous = next;
  }
  return current;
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

  map(locations: readonly StoryLocation[]): StoryMapEncounter[] {
    const { encounters } = this.store.read();
    const result: StoryMapEncounter[] = [];
    for (const visitor of mapVisitorIds) {
      const visitorProgress = encounters[visitor];
      const content = this.mapVisitor(visitor);
      const followUp = currentFollowUp(content, visitorProgress);
      const progress = followUp ? followUp.progress : visitorProgress;
      const encounter = findEncounter(
        visitor,
        locations,
        progress,
        followUp && { id: followUp.content.id, previous: followUp.previous },
      );
      if (!encounter) continue;
      const { avatar, label } = content.map;
      const { nearby, recalled, confirmed, agreement, completed } =
        followUp?.content.map ?? content.map;
      result.push({
        ...encounter,
        startingPage: progress && {
          pageId: progress.pageId,
          title: locations.find(({ pageId }) => pageId === progress.pageId)?.title,
        },
        agreement,
        completed: progress?.reported ? completed : undefined,
        avatar,
        label,
        name: content.guest.name,
        introduction: nearby.replaceAll('{title}', () => encounter.anchor.title || '这篇笔记'),
        recalled,
        confirmed,
      });
    }
    return result;
  }

  mapRevisits(locations: readonly StoryLocation[]): StoryMapRevisit[] {
    const visiblePages = new Map(locations.map((page) => [page.pageId, page]));
    const { encounters } = this.store.read();
    const revisits: StoryMapRevisit[] = [];
    for (const visitor of mapVisitorIds) {
      const progress = encounters[visitor];
      if (!progress?.reported) continue;
      const content = this.mapVisitor(visitor);
      const addRevisit = (line?: string, selected?: MapEncounterProgress) => {
        if (!line || !selected?.reported) return;
        const page = visiblePages.get(selected.pageId);
        if (!page) return;
        revisits.push({
          page,
          speaker: content.guest.name,
          text: line.replaceAll('{title}', () => page.title || '这篇笔记'),
        });
      };
      addRevisit(content.map.revisit, progress);
      for (const followUp of content.followUps ?? [])
        addRevisit(followUp.map.revisit, followUpProgress(progress, followUp.id));
    }
    return revisits;
  }

  async select(encounter: StoryEncounter, pageId: string): Promise<void> {
    await this.store.update((current) => {
      const visitor = current.encounters[encounter.visitor];
      const { followUpId } = encounter;
      const previous = followUpId ? followUpProgress(visitor, followUpId) : visitor;
      if (
        !previous &&
        followUpId !== currentFollowUp(this.mapVisitor(encounter.visitor), visitor)?.content.id
      )
        throw new Error('这次约定暂时不可用。');
      return recordEncounter(
        current,
        encounter.visitor,
        chooseStartingPage(previous, encounter, pageId),
        followUpId,
      );
    });
  }

  room(presence?: CafePresence): StoryRoomView {
    const progress = this.store.read();
    const { cafe } = this.content;
    const reunion = this.cafeReunion(progress);
    const guildNote = this.readRoomFacts?.().guildCommissionCompleted ? cafe.guildNote : undefined;
    if (presence)
      return {
        background: cafe.background,
        guests: [this.guestFor(presence.characterId, reunion)],
        // The production code background already paints the table setting;
        // reunion prop overlays stay only in the legacy editor playtest.
        props: [],
      };
    const guests: StoryGuest[] = [this.guestFor('cafe-regular', reunion)];
    for (const id of mapVisitorIds) {
      const visitor = this.mapVisitor(id);
      if (this.visitorGreeting(visitor, progress.encounters[id]))
        guests.push({ ...visitor.guest, id });
    }
    return { background: cafe.background, guests, props: reunion?.props ?? [], note: guildNote };
  }

  async enterReadingRoom(presence: CafePresence): Promise<StoryRoomView> {
    const view = this.room(presence);
    const note = this.content.cafe.reunionNote;
    if (!note || presence.characterId !== 'cafe-regular' || !this.cafeReunion(this.store.read()))
      return view;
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
    if (guest === 'cafe-regular')
      return {
        ...this.dialogueById(
          this.cafeReunion(progress)?.dialogue ?? this.content.cafe.firstDialogue,
        ),
        guildTopics,
      };
    const visitor = this.mapVisitor(guest);
    const visitorProgress = progress.encounters[guest];
    const greeting = this.visitorGreeting(visitor, visitorProgress);
    return (
      greeting && {
        ...this.dialogueById(greeting.id),
        followUpId: greeting.followUpId,
        agreement: this.pendingAgreement(visitor, visitorProgress, greeting.followUpId),
        guildTopics,
      }
    );
  }

  /** Cafe reading mode deliberately bypasses legacy agreements and report choices. */
  talkReading(guest: StoryGuest['id'], presence?: CafePresence): StoryConversation | undefined {
    const guildTopics = this.guildTopicsFor(guest);
    if (guest === 'cafe-regular') {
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
    const visitor = this.mapVisitor(guest);
    const dialogueId = visitor.dialogues.reading ?? visitor.dialogues.beforeStartingPage;
    if (!dialogueId) return undefined;
    const dialogue = this.dialogueById(dialogueId);
    return {
      ...dialogue,
      choices: dialogue.choices.filter(({ kind }) => kind !== 'report-tidying'),
      guildTopics,
    };
  }

  readingCharacters(): ReadingCharacterVisuals {
    const regularName = this.content.cafe.regular.name ?? '少女';
    const sheepName = this.content.sheep.guest.name ?? '羊女士';
    const partnerName = this.content.partner.guest.name ?? '旅伴';
    return {
      'cafe-regular': {
        name: regularName,
        avatar:
          this.content.cafe.regular.mapAvatar ?? storyLayerVisual(this.content.cafe.regular.art),
        label: `查看${regularName}`,
        firstReadingLine: this.content.cafe.firstMapReadingLine,
      },
      'map-visitor': {
        name: sheepName,
        avatar: this.content.sheep.map.avatar,
        label: this.content.sheep.map.label,
      },
      'trail-partner': {
        name: partnerName,
        avatar: this.content.partner.map.avatar,
        label: this.content.partner.map.label,
      },
    };
  }

  chooseGuildTopic(dialogueId: string, choiceId: string): StoryDialogue {
    const choice = this.dialogueById(dialogueId).choices.find((entry) => entry.id === choiceId);
    if (choice?.kind !== 'open-dialogue') throw new Error('这条话题选项暂时不可用。');
    return this.dialogueById(choice.target);
  }

  async choose(
    guest: StoryGuest['id'],
    dialogueId: string,
    choiceId: string,
    followUpId?: string,
  ): Promise<StoryConversation> {
    const choice = this.dialogueById(dialogueId).choices.find((entry) => entry.id === choiceId);
    if (!choice) throw new Error('找不到这条交谈选项。');
    const response = this.dialogueById(choice.target);
    const agreement =
      choice.kind !== 'report-tidying' && guest !== 'cafe-regular'
        ? this.pendingAgreement(
            this.mapVisitor(guest),
            this.store.read().encounters[guest],
            followUpId,
          )
        : undefined;
    if (choice.kind === 'remember-dialogue') {
      await this.store.update((progress) => completeConversation(progress, dialogueId));
    }
    if (choice.kind === 'report-tidying') {
      if (guest === 'cafe-regular') throw new Error('请向一起选起点的伙伴回报。');
      const visitor = this.mapVisitor(guest);
      const invited = followUpId
        ? visitor.followUps?.find((followUp) => followUp.id === followUpId)?.dialogues.invited
        : visitor.dialogues.invited;
      if (!invited || !reachableDialogues([invited], this.dialogues, true).has(dialogueId))
        throw new Error('请在对应约定的交谈中回报。');
      await this.store.update((progress) => {
        const visitorProgress = progress.encounters[guest];
        const previous = followUpId
          ? followUpProgress(visitorProgress, followUpId)
          : visitorProgress;
        return recordEncounter(progress, guest, reportTidying(previous), followUpId);
      });
    }
    return { ...response, followUpId, agreement };
  }

  private mapVisitor(visitor: MapVisitorId): MapVisitorContent {
    return visitor === 'map-visitor' ? this.content.sheep : this.content.partner;
  }

  private guestFor(id: StoryGuest['id'], reunion: ReturnType<Story['cafeReunion']>): StoryGuest {
    if (id !== 'cafe-regular') return { ...this.mapVisitor(id).guest, id };
    const regular: StoryGuest = { ...this.content.cafe.regular, id };
    return reunion ? { ...regular, art: storyLayerAt(regular.art, reunion.sprite) } : regular;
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

  private pendingAgreement(
    visitor: MapVisitorContent,
    progress: MapVisitorProgress | undefined,
    followUpId?: string,
  ): StoryConversation['agreement'] {
    const selected = followUpId ? followUpProgress(progress, followUpId) : progress;
    if (!selected || selected.reported) return undefined;
    const mapCopy = followUpId
      ? visitor.followUps?.find(({ id }) => id === followUpId)?.map
      : visitor.map;
    return (
      mapCopy && {
        pageId: selected.pageId,
        text: mapCopy.agreement,
      }
    );
  }

  private visitorGreeting(content: MapVisitorContent, progress: MapVisitorProgress | undefined) {
    const followUp = currentFollowUp(content, progress);
    if (followUp) {
      const stage = visitorStage(followUp.progress);
      return {
        id: followUp.content.dialogues[stage === 'empty' ? 'available' : stage],
        followUpId: followUp.content.id,
      };
    }
    const stage = visitorStage(progress);
    const id = stage === 'empty' ? content.dialogues.beforeStartingPage : content.dialogues[stage];
    return id ? { id, followUpId: undefined } : undefined;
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

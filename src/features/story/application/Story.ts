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
  type StoryTask,
  type StoryTaskStatus,
} from './StoryContent.js';

export interface StoryStore {
  read(): StoryProgress;
  update(change: (current: StoryProgress) => StoryProgress): Promise<void>;
}

export interface StoryTaskProgress {
  current: number;
  target: number;
  completed: boolean;
}

export interface StoryTaskPort {
  start(input: { key: string; pageId: string; task: StoryTask }): Promise<void>;
  cancel(key: string): Promise<void>;
  refresh(key: string): Promise<StoryTaskProgress | undefined>;
  status(key: string): StoryTaskProgress | undefined;
}

export function storyTaskKey(visitor: MapVisitorId, followUpId?: string): string {
  return `story:${visitor}:${followUpId ?? 'first'}`;
}

export interface StoryStartingPage {
  pageId: string;
  title?: string;
}

export interface StoryMapEncounter extends StoryEncounter {
  startingPage?: StoryStartingPage;
  agreement?: string;
  task?: StoryTaskStatus;
  completed?: string;
  avatar: string;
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
    private readonly tasks?: StoryTaskPort,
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
      const { nearby, recalled, confirmed, agreement, completed, task } =
        followUp?.content.map ?? content.map;
      result.push({
        ...encounter,
        startingPage: progress && {
          pageId: progress.pageId,
          title: locations.find(({ pageId }) => pageId === progress.pageId)?.title,
        },
        agreement,
        task: this.taskStatus(task, encounter.visitor, followUp?.content.id),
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
    const key = storyTaskKey(encounter.visitor, encounter.followUpId);
    const task = this.taskFor(encounter.visitor, encounter.followUpId);
    let started = false;
    if (task && this.tasks) {
      await this.tasks.start({ key, pageId, task });
      started = true;
    }
    try {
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
    } catch (error) {
      if (started) await this.tasks?.cancel(key);
      throw error;
    }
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
      const visitor = this.mapVisitor(id);
      if (this.visitorGreeting(visitor, progress.encounters[id]))
        guests.push({ ...visitor.guest, id });
    }
    const guildNote = this.readRoomFacts?.().guildCommissionCompleted ? cafe.guildNote : undefined;
    return { background: cafe.background, guests, props: reunion?.props ?? [], guildNote };
  }

  talk(guest: StoryGuest['id']): StoryConversation | undefined {
    const progress = this.store.read();
    const completed = this.readRoomFacts?.().guildCompletedTypes ?? [];
    const guildTopics = storyGuildCompletions.flatMap((type) => {
      const topic = this.content.cafe.guildTopics?.[type];
      return topic?.guest === guest && completed.includes(type)
        ? [{ label: topic.label, dialogue: this.dialogueById(topic.dialogue) }]
        : [];
    });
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
        agreement: this.pendingAgreement(guest, visitor, visitorProgress, greeting.followUpId),
        guildTopics,
      }
    );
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
            guest,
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
      const task = this.taskFor(guest, followUpId);
      if (task && this.tasks) {
        const key = storyTaskKey(guest, followUpId);
        const status = await this.tasks.refresh(key);
        if (status && !status.completed) throw new Error('这项整理还没有完成。');
      }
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

  private pendingAgreement(
    visitorId: MapVisitorId,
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
        task: this.taskStatus(mapCopy.task, visitorId, followUpId),
      }
    );
  }

  private taskFor(visitor: MapVisitorId, followUpId?: string): StoryTask | undefined {
    const content = this.mapVisitor(visitor);
    return followUpId
      ? content.followUps?.find(({ id }) => id === followUpId)?.map.task
      : content.map.task;
  }

  private taskStatus(
    task: StoryTask | undefined,
    visitor: MapVisitorId,
    followUpId?: string,
  ): StoryTaskStatus | undefined {
    if (!task || !this.tasks) return undefined;
    const progress = this.tasks.status(storyTaskKey(visitor, followUpId));
    return {
      label: task.kind === 'reduce-text' ? '精简正文' : '删除内容块',
      current: progress?.current ?? 0,
      target: task.count,
      completed: progress?.completed ?? false,
    };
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

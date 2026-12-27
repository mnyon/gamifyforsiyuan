import type { Story } from '../application/Story.js';
import type { CafeJournalStore } from '../application/CafeJournal.js';
import type {
  CafeMemoryStore,
  CafeNoticeStore,
  CafePageReader,
  CafePreferencesStore,
  CafeReactionLogStore,
} from '../application/CafeChatPorts.js';
import type { CafeReply } from '../application/CafeReply.js';
import type {
  StoryConversation,
  StoryGuest,
  StoryPortraitVisual,
  StoryRoomNote,
  StoryRoomView,
} from '../application/StoryContent.js';
import { isStoryCodeBackground, storyLayerVisual } from '../application/StoryContent.js';
import type { CafePresence } from '../domain/ReadingPresence.js';
import { backgroundAmbience } from './CafeAmbience.js';
import { CafeConversation } from './CafeConversation.js';
import { storyBackground, storyVisual, updateStoryVisual } from './StoryArt.js';
import { storyLampIcon } from './StoryLamp.js';
import {
  captureEditorFocus,
  labelPortrait,
  place,
  reflectStoryLamp,
  setRoomSidebar,
  storyRoomButton as button,
  type EditorFocus,
} from './StoryRoomDom.js';

interface StoryRoomActions {
  cafeJournal?: CafeJournalStore;
  cafeMemory?: CafeMemoryStore;
  cafeReactionLog?: CafeReactionLogStore;
  cafePreferences?: CafePreferencesStore;
  cafePageReader?: CafePageReader;
  cafeReadingWindow?: () => readonly string[];
  cafeReply?: CafeReply;
  cafeNotice?: CafeNoticeStore;
  onCafeNoticeChange?: () => void;
  onReport?: () => void;
  openNote?: (pageId: string) => boolean;
  resolveCafe?: () => Promise<CafePresence | undefined>;
  talk?: (guest: StoryGuest['id'], presence?: CafePresence) => StoryConversation | undefined;
}

/** The wall light opens a modal room. A conversation has its own local cursor. */
export class StoryRoom {
  private readonly lamp: HTMLButtonElement;
  private readonly room = document.createElement('dialog');
  private readonly scene = document.createElement('div');
  private readonly guestActions = document.createElement('div');
  private readonly reading = document.createElement('section');
  private readonly dialogue = document.createElement('section');
  private readonly closeRoom: HTMLButtonElement;
  private readingMode = false;
  private presence?: CafePresence;
  private dialogueOrigin?: HTMLButtonElement;
  private lastReadingGuest?: StoryGuest['id'];
  private openAttempt = 0;
  private readingDialogueSave?: Promise<void>;
  private cafeConversation?: CafeConversation;
  private cafeNoticeUnread = false;
  private speaker?: { guest: StoryGuest; sprite?: Element; idleArt: StoryPortraitVisual };
  private dialoguePortrait?: Element;
  private editorFocus?: EditorFocus;
  private noteToOpen?: { pageId: string; control: HTMLButtonElement; status: HTMLElement };

  constructor(
    root: ShadowRoot,
    private readonly story: Story,
    private readonly actions: StoryRoomActions = {},
  ) {
    this.lamp = button('', 'story-lamp', () => {
      if (this.room.open) this.room.close();
      else void this.open();
    });
    this.lamp.innerHTML =
      storyLampIcon('story-desktop-lamp', 'story-lamp-icon') +
      '<span class="story-lamp-label">进入咖啡屋</span>';
    this.lamp.setAttribute('aria-label', '进入咖啡屋');
    this.lamp.setAttribute('aria-haspopup', 'dialog');
    this.lamp.title = '进入咖啡屋';
    this.lamp.onpointerdown = () => {
      this.editorFocus = captureEditorFocus();
    };
    this.lamp.onpointercancel = () => {
      this.editorFocus = undefined;
    };
    this.room.className = 'story-room';
    this.room.setAttribute('aria-label', '咖啡屋');
    this.scene.className = 'story-room-scene';
    this.guestActions.className = 'story-room-guest-actions';
    this.reading.className = 'story-reading';
    this.reading.hidden = true;
    this.reading.setAttribute('aria-live', 'polite');
    this.dialogue.className = 'story-dialogue';
    this.dialogue.setAttribute('aria-label', '交谈');
    this.dialogue.hidden = true;
    this.closeRoom = button('出门', 'story-room-exit', () => this.room.close());
    this.room.append(this.scene, this.guestActions, this.dialogue, this.reading, this.closeRoom);
    this.room.onkeydown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!this.dialogue.hidden && !this.cafeConversation) this.closeDialogue();
      else this.room.close();
    };
    this.room.onclose = () => {
      if (this.room.open) return;
      const note = this.noteToOpen;
      this.noteToOpen = undefined;
      if (note) {
        if (!this.openStartingPage(note.pageId)) {
          this.room.showModal();
          note.status.textContent = '暂时无法打开这篇笔记。';
          note.control.focus({ preventScroll: true });
          return;
        }
        this.editorFocus = undefined;
      }
      this.closeDialogue(false);
      this.room.classList.remove('story-room-sidebar');
      reflectStoryLamp(this.lamp, false, false);
      this.actions.onCafeNoticeChange?.();
      this.guestActions.replaceChildren();
      this.reading.hidden = true;
      this.reading.replaceChildren();
      const focus = this.editorFocus;
      this.editorFocus = undefined;
      if (!focus?.element.isConnected) return;
      focus.element.focus({ preventScroll: true });
      if (focus.range && focus.element.contains(focus.range.commonAncestorContainer)) {
        const selection = document.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(focus.range);
      }
    };
    root.append(this.lamp, this.room);
  }

  destroy(): void {
    this.noteToOpen = undefined;
    if (this.room.open) this.room.close();
    this.room.remove();
    this.lamp.remove();
  }

  async open(): Promise<void> {
    if (this.room.open || this.noteToOpen) return;
    const attempt = ++this.openAttempt;
    const previousCafe = this.cafeConversation;
    this.editorFocus ??= captureEditorFocus();
    if (this.actions.resolveCafe && this.cafeReady()) {
      this.room.classList.add('story-room-sidebar');
      this.room.show();
    } else {
      this.room.classList.remove('story-room-sidebar');
      this.room.showModal();
    }
    reflectStoryLamp(this.lamp, true, this.cafeNoticeUnread);
    this.closeRoom.focus({ preventScroll: true });
    this.scene.replaceChildren();
    this.guestActions.replaceChildren();
    this.closeDialogue(false);
    try {
      if (this.actions.resolveCafe) {
        this.reading.replaceChildren();
        const loading = document.createElement('p');
        loading.className = 'story-reading-copy';
        loading.textContent = '正在看看今天谁在这里……';
        this.reading.append(loading);
        this.reading.hidden = false;
      }
      const presence = this.actions.resolveCafe ? await this.actions.resolveCafe() : undefined;
      if (this.readingDialogueSave) await this.readingDialogueSave;
      if (previousCafe?.settled) await previousCafe.settled;
      if (!this.room.open || attempt !== this.openAttempt) return;
      this.cafeConversation = undefined;
      this.presence = presence;
      setRoomSidebar(this.room, presence?.characterId === 'cafe-regular' && this.cafeReady());
      const guest = presence?.characterId;
      const hostChanged = !!guest && !!this.lastReadingGuest && guest !== this.lastReadingGuest;
      this.readingMode = !!presence;
      const view = this.story.room(presence);
      if (!this.room.open || attempt !== this.openAttempt) return;
      this.draw(view, hostChanged);
      this.lastReadingGuest = guest;
    } catch {
      if (!this.room.open || attempt !== this.openAttempt) return;
      this.scene.replaceChildren();
      this.reading.hidden = true;
      this.reading.replaceChildren();
      this.showReadError();
    }
  }

  private draw(view: StoryRoomView, hostChanged = false): void {
    this.scene.replaceChildren(storyBackground(view.background, 'story-room-background'));
    if (isStoryCodeBackground(view.background)) {
      const ambience = backgroundAmbience(view.background.background);
      if (ambience) this.scene.append(ambience);
    }
    this.reading.replaceChildren();
    this.reading.hidden = true;
    for (const prop of view.props) {
      const art = storyVisual(storyLayerVisual(prop), 'story-prop');
      place(art, prop);
      this.scene.append(art);
    }
    for (const guest of view.guests) {
      if (this.readingMode) {
        const label = guest.name ? `和${guest.name}聊聊` : guest.label;
        const control = button(label, '', () => this.talk(guest, control));
        this.guestActions.append(control);
        if (guest.id === 'cafe-regular' && this.cafeReady())
          this.openCafeConversation(guest, control);
        continue;
      }
      const sprite = storyVisual(storyLayerVisual(guest.art), 'story-guest-art');
      const control = button('', 'story-guest', () => this.talk(guest, control));
      control.setAttribute('aria-label', guest.label);
      control.title = guest.label;
      place(control, guest.art);
      control.append(sprite);
      this.scene.append(control);
    }
    if (view.note) {
      const note = view.note;
      const control = button('', 'story-room-note', () => this.readRoomNote(note, control));
      control.setAttribute('aria-label', note.label);
      control.title = note.label;
      place(control, note);
      this.scene.append(control);
    }
    const guest = view.guests[0];
    if (hostChanged && guest && !this.cafeConversation)
      this.addReadingNote(`这次在屋里的是${guest.name ?? '另一位客人'}。`);
  }

  private talk(guest: StoryGuest, control: HTMLButtonElement): void {
    if (this.readingMode && guest.id === 'cafe-regular' && this.cafeReady()) {
      this.openCafeConversation(guest, control, true);
      return;
    }
    this.closeDialogue(false);
    this.reading.hidden = true;
    this.dialogueOrigin = control;
    this.speaker = {
      guest,
      sprite: control.firstElementChild ?? undefined,
      idleArt: storyLayerVisual(guest.art),
    };
    try {
      const dialogue =
        this.readingMode && this.actions.talk
          ? this.actions.talk(guest.id, this.presence)
          : this.story.talk(guest.id);
      if (dialogue) this.showDialogue(dialogue, 0);
    } catch {
      this.showReadError();
    }
  }

  private cafeReady(): boolean {
    return !!(
      this.actions.cafeJournal &&
      this.actions.cafeMemory &&
      this.actions.cafeReactionLog &&
      this.actions.cafePreferences
    );
  }

  private openCafeConversation(guest: StoryGuest, control: HTMLButtonElement, focus = false): void {
    const existing = this.cafeConversation;
    this.dialogueOrigin = control;
    const conversation =
      existing ??
      new CafeConversation(
        {
          journal: this.actions.cafeJournal!,
          memory: this.actions.cafeMemory!,
          traces: this.actions.cafeReactionLog!,
          preferences: this.actions.cafePreferences!,
          pages: this.actions.cafePageReader,
          readingWindow: this.actions.cafeReadingWindow,
          reply: this.actions.cafeReply,
          notice: this.actions.cafeNotice,
        },
        (sprite) => {
          if (this.dialogue.contains(conversation.element) && this.room.open)
            this.showSpeaker(guest, undefined, sprite);
        },
        () => this.actions.onCafeNoticeChange?.(),
      );
    this.cafeConversation = conversation;
    this.room.classList.add('story-room-conversing', 'story-room-sidebar');
    this.dialogue.setAttribute('aria-label', '和少女交谈');
    this.dialogue.replaceChildren(conversation.element);
    this.dialogue.hidden = false;
    this.guestActions.hidden = true;
    if (!existing)
      conversation.start({
        regularMapReadingOpened: this.presence?.regularMapReadingOpened,
        hasRecentWriting: this.presence?.hasRecentWriting,
      });
    else conversation.restore(focus);
  }

  /** Append a notice live when her corner is visible; otherwise ask the host to queue it. */
  async deliverCafeNotice(pending: { text: string; expression: string }): Promise<boolean> {
    const conversation = this.cafeConversation;
    if (!this.room.open || !conversation || !this.dialogue.contains(conversation.element))
      return false;
    return conversation.receiveNotice(pending.text, pending.expression);
  }

  setCafeNotice(unread: boolean): void {
    this.cafeNoticeUnread = unread;
    reflectStoryLamp(this.lamp, this.room.open, unread);
  }

  private addReadingNote(text: string): void {
    const note = document.createElement('p');
    note.className = 'story-reading-change';
    note.textContent = text;
    this.reading.append(note);
    this.reading.hidden = false;
  }

  private readRoomNote(note: StoryRoomNote, control: HTMLButtonElement): void {
    this.closeDialogue(false);
    this.dialogueOrigin = control;
    const text = document.createElement('p');
    text.className = 'story-room-note-text';
    text.textContent = note.text;
    const close = button('放回便笺', '', () => this.closeDialogue());
    this.dialogue.setAttribute('aria-label', note.label);
    this.dialogue.replaceChildren(text, close);
    this.dialogue.hidden = false;
    close.focus({ preventScroll: true });
  }

  private showReadError(): void {
    this.showDialogue(
      {
        id: 'read-error',
        lines: [{ id: 'unavailable', text: '暂时无法读取故事记录。' }],
        choices: [],
      },
      0,
    );
  }

  private closeDialogue(restoreFocus = true): void {
    this.room.classList.remove('story-room-conversing');
    this.cafeConversation = undefined;
    this.dialogue.hidden = true;
    this.dialogue.replaceChildren();
    this.dialoguePortrait?.remove();
    this.dialoguePortrait = undefined;
    this.guestActions.hidden = false;
    const speaker = this.speaker;
    this.speaker = undefined;
    if (speaker?.sprite) updateStoryVisual(speaker.sprite, speaker.idleArt);
    const origin = this.dialogueOrigin;
    this.dialogueOrigin = undefined;
    if (restoreFocus) (origin ?? this.closeRoom).focus({ preventScroll: true });
  }

  private showSpeaker(
    guest: StoryGuest,
    sceneSprite?: Element,
    sprite?: StoryPortraitVisual,
  ): Element | undefined {
    const lineArt = sprite ?? storyLayerVisual(guest.art);
    if (sceneSprite) return updateStoryVisual(sceneSprite, lineArt);
    const asset =
      typeof guest.dialoguePortrait === 'string'
        ? guest.dialoguePortrait
        : (sprite ?? guest.dialoguePortrait ?? lineArt);
    const label = guest.name ? `${guest.name}立绘` : '角色立绘';
    if (this.dialoguePortrait) {
      this.dialoguePortrait = updateStoryVisual(this.dialoguePortrait, asset);
      labelPortrait(this.dialoguePortrait, label);
      return undefined;
    }
    const portrait = storyVisual(asset, 'story-dialogue-portrait');
    labelPortrait(portrait, label);
    this.dialoguePortrait = portrait;
    this.scene.append(portrait);
    this.guestActions.hidden = true;
    return undefined;
  }

  private showDialogue(dialogue: StoryConversation, index: number, returnTo?: () => void): void {
    this.dialogue.setAttribute('aria-label', '交谈');
    const line = document.createElement('p');
    line.setAttribute('aria-live', 'polite');
    const beat = dialogue.lines[index];
    line.textContent = beat.text;
    const speaker = this.speaker;
    if (speaker) {
      const updated = this.showSpeaker(speaker.guest, speaker.sprite, beat.sprite);
      if (updated) speaker.sprite = updated;
    }
    const actions = document.createElement('div');
    actions.className = 'story-dialogue-actions';
    if (index + 1 < dialogue.lines.length) {
      actions.append(button('继续', '', () => this.showDialogue(dialogue, index + 1, returnTo)));
    } else {
      if (this.readingMode && speaker?.guest.id === 'cafe-regular') {
        this.readingDialogueSave = this.story.rememberReadingDialogue(dialogue).catch(() => {
          if (!this.room.open || !this.dialogue.contains(line)) return;
          const status = document.createElement('p');
          status.setAttribute('role', 'status');
          status.textContent = '这一段交谈暂时没能记下来。';
          this.dialogue.append(status);
        });
      }
      for (const choice of dialogue.choices) {
        const control = button(choice.label, '', () => {
          if (!speaker) return;
          if (returnTo) {
            const response = this.story.chooseGuildTopic(dialogue.id, choice.id);
            this.showDialogue(response, 0, returnTo);
            return;
          }
          const pendingControls = actions.querySelectorAll<HTMLButtonElement>(
            '.story-choice, .story-starting-note, .story-guild-topic',
          );
          for (const option of pendingControls) option.disabled = true;
          void this.answer(speaker.guest.id, dialogue, choice, control, line, pendingControls);
        });
        control.className = 'story-choice';
        actions.append(control);
      }
      const topics = [...(dialogue.guildTopics ?? [])];
      if (dialogue.writingTopic) topics.unshift(dialogue.writingTopic);
      for (const [topicIndex, topic] of topics.entries()) {
        const back = () => {
          this.showDialogue(dialogue, index);
          this.dialogue
            .querySelectorAll<HTMLButtonElement>('.story-guild-topic')
            [topicIndex]?.focus({ preventScroll: true });
        };
        actions.append(
          button(topic.label, 'story-guild-topic', () =>
            this.showDialogue(topic.dialogue, 0, back),
          ),
        );
      }
    }
    this.dialogue.replaceChildren(line);
    if (dialogue.agreement?.text) {
      const agreement = document.createElement('p');
      agreement.className = 'story-agreement';
      agreement.textContent = dialogue.agreement.text;
      this.dialogue.append(agreement);
    }
    this.dialogue.append(actions);
    const pageId = dialogue.agreement?.pageId;
    if (pageId && this.actions.openNote) {
      const status = document.createElement('div');
      status.setAttribute('role', 'status');
      const openNote = button('打开起点笔记', 'story-starting-note', () => {
        this.noteToOpen = { pageId, control: openNote, status };
        this.room.close();
      });
      actions.append(openNote);
      actions.after(status);
    }
    if (returnTo) actions.append(button('返回交谈', '', returnTo));
    actions.append(button('收起对话', '', () => this.closeDialogue()));
    if (speaker?.guest.name) {
      const name = document.createElement('p');
      name.className = 'story-speaker';
      name.textContent = speaker.guest.name;
      this.dialogue.prepend(name);
    }
    this.dialogue.hidden = false;
    actions.querySelector('button')?.focus({ preventScroll: true });
  }

  private openStartingPage(pageId: string): boolean {
    try {
      return this.actions.openNote?.(pageId) ?? false;
    } catch {
      return false;
    }
  }

  private async answer(
    guest: StoryGuest['id'],
    dialogue: StoryConversation,
    choice: StoryConversation['choices'][number],
    control: HTMLButtonElement,
    line: HTMLElement,
    pendingControls: NodeListOf<HTMLButtonElement>,
  ): Promise<void> {
    try {
      const response = await this.story.choose(guest, dialogue.id, choice.id, dialogue.followUpId);
      if (this.room.open && this.dialogue.contains(control)) this.showDialogue(response, 0);
    } catch (error) {
      line.textContent =
        error instanceof Error && error.message
          ? error.message
          : '刚才的话没能记下来。可以再试一次。';
      for (const option of pendingControls) option.disabled = false;
      return;
    }
    if (choice.kind === 'report-tidying') this.actions.onReport?.();
  }
}

import type { Story } from '../application/Story.js';
import type {
  StoryConversation,
  StoryGuest,
  StoryPlacement,
  StoryRoomNote,
  StoryRoomView,
} from '../application/StoryContent.js';
import { storyAssetUrl, storyImage } from './StoryArt.js';

function place(element: HTMLElement, layer: StoryPlacement): void {
  element.style.left = layer.x + '%';
  element.style.top = layer.y + '%';
  element.style.width = layer.width + '%';
}

function button(label: string, className: string, run: () => void): HTMLButtonElement {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = className;
  control.textContent = label;
  control.onclick = run;
  return control;
}

interface EditorFocus {
  element: HTMLElement;
  range?: Range;
}

interface StoryRoomActions {
  onReport?: () => void;
  openNote?: (pageId: string) => boolean;
}

function captureEditorFocus(): EditorFocus | undefined {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement) || !element.closest('.protyle-wysiwyg')) return undefined;
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
  return {
    element,
    range:
      range && element.contains(range.commonAncestorContainer) ? range.cloneRange() : undefined,
  };
}

/** The wall light opens a modal room. A conversation has its own local cursor. */
export class StoryRoom {
  private readonly lamp: HTMLButtonElement;
  private readonly room = document.createElement('dialog');
  private readonly scene = document.createElement('div');
  private readonly dialogue = document.createElement('section');
  private readonly closeRoom: HTMLButtonElement;
  private dialogueOrigin?: HTMLButtonElement;
  private speaker?: {
    id: StoryGuest['id'];
    name?: string;
    sprite: HTMLImageElement;
    idleArt: string;
  };
  private editorFocus?: EditorFocus;
  private noteToOpen?: { pageId: string; control: HTMLButtonElement; status: HTMLElement };

  constructor(
    root: ShadowRoot,
    private readonly story: Story,
    private readonly actions: StoryRoomActions = {},
  ) {
    this.lamp = button('', 'story-lamp', () => this.open());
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
    this.dialogue.className = 'story-dialogue';
    this.dialogue.setAttribute('aria-label', '交谈');
    this.dialogue.hidden = true;
    this.closeRoom = button('出门', 'story-room-exit', () => this.room.close());
    this.room.append(this.scene, this.dialogue, this.closeRoom);
    this.room.onkeydown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!this.dialogue.hidden) this.closeDialogue();
      else this.room.close();
    };
    this.room.onclose = () => {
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

  open(): void {
    if (this.room.open || this.noteToOpen) return;
    this.editorFocus ??= captureEditorFocus();
    this.room.showModal();
    this.closeRoom.focus({ preventScroll: true });
    try {
      this.draw(this.story.room());
    } catch {
      this.scene.replaceChildren();
      this.showReadError();
    }
  }

  private draw(view: StoryRoomView): void {
    this.scene.replaceChildren(storyImage(view.background, 'story-room-background'));
    for (const prop of view.props) {
      const art = storyImage(prop.asset, 'story-prop');
      place(art, prop);
      this.scene.append(art);
    }
    for (const guest of view.guests) {
      const sprite = storyImage(guest.art.asset, 'story-guest-art');
      const control = button('', 'story-guest', () => this.talk(guest, control, sprite));
      control.setAttribute('aria-label', guest.label);
      control.title = guest.label;
      place(control, guest.art);
      control.append(sprite);
      this.scene.append(control);
    }
    if (view.guildNote) {
      const note = view.guildNote;
      const control = button('', 'story-room-note', () => this.readRoomNote(note, control));
      control.setAttribute('aria-label', note.label);
      control.title = note.label;
      place(control, note);
      this.scene.append(control);
    }
  }

  private talk(guest: StoryGuest, control: HTMLButtonElement, sprite: HTMLImageElement): void {
    this.closeDialogue(false);
    this.dialogueOrigin = control;
    this.speaker = { id: guest.id, name: guest.name, sprite, idleArt: guest.art.asset };
    try {
      const dialogue = this.story.talk(guest.id);
      if (dialogue) this.showDialogue(dialogue, 0);
    } catch {
      this.showReadError();
    }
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
    this.dialogue.hidden = true;
    this.dialogue.replaceChildren();
    const speaker = this.speaker;
    this.speaker = undefined;
    if (speaker) speaker.sprite.src = storyAssetUrl(speaker.idleArt);
    const origin = this.dialogueOrigin;
    this.dialogueOrigin = undefined;
    if (restoreFocus) (origin ?? this.closeRoom).focus({ preventScroll: true });
  }

  private showDialogue(dialogue: StoryConversation, index: number, returnTo?: () => void): void {
    this.dialogue.setAttribute('aria-label', '交谈');
    const line = document.createElement('p');
    line.setAttribute('aria-live', 'polite');
    const beat = dialogue.lines[index];
    line.textContent = beat.text;
    const speaker = this.speaker;
    if (speaker) speaker.sprite.src = storyAssetUrl(beat.sprite ?? speaker.idleArt);
    const actions = document.createElement('div');
    actions.className = 'story-dialogue-actions';
    if (index + 1 < dialogue.lines.length) {
      actions.append(button('继续', '', () => this.showDialogue(dialogue, index + 1, returnTo)));
    } else {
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
          void this.answer(speaker.id, dialogue, choice, control, line, pendingControls);
        });
        control.className = 'story-choice';
        actions.append(control);
      }
      for (const [topicIndex, topic] of (dialogue.guildTopics ?? []).entries()) {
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
    if (dialogue.agreement?.task) {
      const task = dialogue.agreement.task;
      const progress = document.createElement('p');
      progress.className = 'story-task-progress';
      progress.textContent = task.completed
        ? `${task.label}已完成，可以回去告诉对方。`
        : `${task.label}进度：${task.current} / ${task.target}`;
      this.dialogue.append(progress);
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
    if (speaker?.name) {
      const name = document.createElement('p');
      name.className = 'story-speaker';
      name.textContent = speaker.name;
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

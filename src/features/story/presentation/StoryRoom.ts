import type { Story } from '../application/Story.js';
import type {
  StoryDialogue,
  StoryGuest,
  StoryLayer,
  StoryRoomView,
} from '../application/StoryContent.js';
import { storyAssetUrl, storyImage } from './StoryArt.js';

function place(element: HTMLElement, layer: StoryLayer): void {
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
  private speaker?: {
    id: StoryGuest['id'];
    control: HTMLButtonElement;
    sprite: HTMLImageElement;
    idleArt: string;
  };
  private editorFocus?: EditorFocus;

  constructor(
    root: ShadowRoot,
    private readonly story: Story,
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
    if (this.room.open) this.room.close();
    this.room.remove();
    this.lamp.remove();
  }

  open(): void {
    if (this.room.open) return;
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
  }

  private talk(guest: StoryGuest, control: HTMLButtonElement, sprite: HTMLImageElement): void {
    this.closeDialogue(false);
    this.speaker = { id: guest.id, control, sprite, idleArt: guest.art.asset };
    try {
      const dialogue = this.story.talk(guest.id);
      if (dialogue) this.showDialogue(dialogue, 0);
    } catch {
      this.showReadError();
    }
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
    if (restoreFocus) (speaker?.control ?? this.closeRoom).focus({ preventScroll: true });
  }

  private showDialogue(dialogue: StoryDialogue, index: number): void {
    const line = document.createElement('p');
    line.setAttribute('aria-live', 'polite');
    const beat = dialogue.lines[index];
    line.textContent = beat.text;
    const speaker = this.speaker;
    if (speaker) speaker.sprite.src = storyAssetUrl(beat.sprite ?? speaker.idleArt);
    const actions = document.createElement('div');
    actions.className = 'story-dialogue-actions';
    if (index + 1 < dialogue.lines.length) {
      actions.append(button('继续', '', () => this.showDialogue(dialogue, index + 1)));
    } else {
      for (const choice of dialogue.choices) {
        const control = button(choice.label, '', () => {
          if (!speaker) return;
          const choices = actions.querySelectorAll<HTMLButtonElement>('.story-choice');
          for (const option of choices) option.disabled = true;
          void this.answer(speaker.id, dialogue.id, choice.id, control, line, choices);
        });
        control.className = 'story-choice';
        actions.append(control);
      }
    }
    actions.append(button('收起对话', '', () => this.closeDialogue()));
    this.dialogue.replaceChildren(line, actions);
    this.dialogue.hidden = false;
    actions.querySelector('button')?.focus({ preventScroll: true });
  }

  private async answer(
    guest: StoryGuest['id'],
    dialogueId: string,
    choiceId: string,
    control: HTMLButtonElement,
    line: HTMLElement,
    choices: NodeListOf<HTMLButtonElement>,
  ): Promise<void> {
    try {
      const response = await this.story.choose(guest, dialogueId, choiceId);
      if (this.room.open && this.dialogue.contains(control)) this.showDialogue(response, 0);
    } catch {
      line.textContent = '刚才的话没能记下来。可以再试一次。';
      for (const option of choices) option.disabled = false;
    }
  }
}

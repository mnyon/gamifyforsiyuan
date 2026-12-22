import { createUuid } from '../../progress/domain/uuid.js';
import {
  CafeJournalVisit,
  type CafeEntry,
  type CafeJournalStore,
  type CafeVisit,
} from '../application/CafeJournal.js';
import type { Story } from '../application/Story.js';
import type { StoryConversation, StoryPortraitVisual } from '../application/StoryContent.js';
import type { CafeReply } from '../application/CafeReply.js';
import { cafeReplyMemoryContext } from '../application/CafeMemory.js';
import { cafeButton, CafeTranscript } from './CafeTranscript.js';

type NewEntry = Omit<CafeEntry, 'id'>;
interface DialogueCursor {
  dialogue: StoryConversation;
  index: number;
  previous?: DialogueCursor;
}

/** Holds one visit while the player switches between the room and its dialogue. */
export class CafeConversation {
  readonly element = document.createElement('div');
  private readonly visitId = createUuid();
  private readonly visit: CafeJournalVisit;
  private readonly suggestions = document.createElement('div');
  private readonly input = document.createElement('textarea');
  private readonly send = document.createElement('button');
  private readonly status = document.createElement('div');
  private readonly transcript: CafeTranscript;
  private readonly sit = cafeButton('安静坐一会儿', () => this.sitQuietly());
  private opening?: StoryConversation;
  private cursor?: DialogueCursor;
  private pending?: Promise<void>;
  private visits: readonly CafeVisit[] = [];
  private canRecall = false;
  private choseSilence = false;

  constructor(
    journal: CafeJournalStore,
    private readonly story: Story,
    private readonly showPortrait: (sprite?: StoryPortraitVisual) => void,
    draft: string,
    private readonly reply?: CafeReply,
  ) {
    this.element.className = 'cafe-conversation';
    this.visit = new CafeJournalVisit(journal, this.visitId, Date.now(), createUuid);
    this.transcript = new CafeTranscript(this.visitId);
    this.suggestions.className = 'cafe-suggestions';
    this.suggestions.setAttribute('role', 'group');
    this.suggestions.setAttribute('aria-label', '建议回应');
    this.sit.className = 'cafe-suggestion cafe-suggestion-quiet';
    const form = document.createElement('form');
    form.className = 'cafe-conversation-compose';
    this.input.rows = 2;
    this.input.value = draft;
    this.input.placeholder = '想说点什么？';
    this.input.setAttribute('aria-label', '对少女说');
    this.input.oninput = () => this.updateControls();
    this.send.type = 'submit';
    this.send.className = 'cafe-send';
    this.send.textContent = '发送';
    form.append(this.input, this.send);
    form.onsubmit = (event) => {
      event.preventDefault();
      this.sendMessage();
    };
    this.status.setAttribute('role', 'status');
    this.element.append(this.transcript.element, this.suggestions, form, this.status);
    this.updateControls();
  }

  get draft(): string {
    return this.input.value;
  }

  get settled(): Promise<void> | undefined {
    return this.pending;
  }

  start(dialogue: StoryConversation, canRecall: boolean): void {
    this.opening = dialogue;
    this.canRecall = canRecall;
    this.advance({ dialogue, index: 0 });
  }

  restore(focus = false): void {
    if (this.cursor) this.showPortrait(this.cursor.dialogue.lines[this.cursor.index].sprite);
    this.transcript.update(this.visits, true);
    if (focus)
      (
        this.suggestions.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? this.input
      ).focus({ preventScroll: true });
  }

  private sendMessage(): void {
    const text = this.input.value;
    if (!text.trim() || !this.cursor) return;
    const reply = this.reply;
    if (!reply) {
      this.status.textContent = '当前环境暂时无法发送消息。';
      return;
    }
    let answered = false;
    this.perform(
      async () => {
        const context = cafeReplyMemoryContext(this.visit.read(), this.visitId);
        const answer = await reply({ text, ...context });
        answered = true;
        await this.record([
          { kind: 'player', text },
          { kind: 'girl', text: answer },
        ]);
        this.input.value = '';
        if (this.element.isConnected) this.input.focus({ preventScroll: true });
      },
      () =>
        answered
          ? '她已回应，但这次对话暂时没能保存。原话还留在输入框里，可以重试发送。'
          : '消息没有发出去。她暂时没有回应，原话还留在输入框里。',
    );
  }

  private sitQuietly(): void {
    this.perform(async () => {
      await this.record([
        { kind: 'action', text: '她把杯子挪近了些。你们一起听了一会儿窗外的雨。' },
      ]);
      this.choseSilence = true;
      if (this.element.isConnected) this.transcript.element.focus({ preventScroll: true });
    });
  }

  private advance(next: DialogueCursor): void {
    this.perform(async () => this.show(next));
  }

  private async show(next: DialogueCursor, reply?: NewEntry): Promise<void> {
    const { dialogue, index } = next;
    const beat = dialogue.lines[index];
    const opening = !this.cursor;
    const entries: NewEntry[] = [{ kind: 'girl', text: beat.text }];
    if (reply) entries.unshift(reply);
    await this.record(entries, opening && this.canRecall);
    this.cursor = next;
    this.showPortrait(beat.sprite);
    if (index + 1 === dialogue.lines.length) {
      try {
        await this.story.rememberReadingDialogue(dialogue);
      } catch {
        this.status.textContent = '这段对白已保存，剧情进展暂时没能更新。';
      }
    }
    this.renderActions();
  }

  private renderActions(): void {
    const current = this.cursor;
    this.suggestions.replaceChildren();
    if (!current) {
      const opening = this.opening;
      if (opening)
        this.suggestions.append(
          this.suggestion('重试', () => this.advance({ dialogue: opening, index: 0 })),
        );
      return;
    }
    const { dialogue, index, previous } = current;
    if (index + 1 < dialogue.lines.length) {
      this.suggestions.append(
        this.suggestion('继续', () => this.advance({ ...current, index: index + 1 }), 'continue'),
      );
    } else {
      for (const choice of dialogue.choices) {
        const button = this.suggestion(choice.label, () => {
          this.perform(async () => {
            const next = previous
              ? this.story.chooseGuildTopic(dialogue.id, choice.id)
              : await this.story.choose(
                  'cafe-regular',
                  dialogue.id,
                  choice.id,
                  dialogue.followUpId,
                );
            await this.show(
              { dialogue: next, index: 0, previous },
              { kind: 'player', text: choice.label, event: dialogue.id + ':' + choice.id },
            );
          });
        });
        this.suggestions.append(button);
      }
      const topics = [...(dialogue.guildTopics ?? [])];
      if (dialogue.writingTopic) topics.unshift(dialogue.writingTopic);
      for (const topic of topics) {
        const button = this.suggestion(topic.label, () => {
          this.perform(async () =>
            this.show(
              { dialogue: topic.dialogue, index: 0, previous: current },
              { kind: 'player', text: topic.label },
            ),
          );
        });
        this.suggestions.append(button);
      }
    }
    if (previous)
      this.suggestions.append(
        this.suggestion(
          '返回交谈',
          () => {
            this.cursor = previous;
            this.showPortrait(previous.dialogue.lines[previous.index].sprite);
            this.renderActions();
            this.suggestions.querySelector('button')?.focus({ preventScroll: true });
          },
          'secondary',
        ),
      );
    this.suggestions.append(this.sit);
  }

  private suggestion(
    label: string,
    run: () => void,
    kind?: 'continue' | 'secondary',
  ): HTMLButtonElement {
    const button = cafeButton(label, run);
    button.className = kind ? `cafe-suggestion cafe-suggestion-${kind}` : 'cafe-suggestion';
    return button;
  }

  private async record(entries: readonly NewEntry[], recall = false): Promise<void> {
    this.visits = await this.visit.record(entries, recall);
    this.transcript.update(this.visits, true);
  }

  private perform(
    work: () => Promise<void>,
    error: string | (() => string) = '刚才的交谈暂时存不下来，可以重试。',
  ): void {
    if (this.pending) return;
    const refocus = this.suggestions.matches(':focus-within');
    this.status.textContent = '';
    this.pending = Promise.resolve()
      .then(work)
      .catch(() => {
        this.status.textContent = typeof error === 'function' ? error() : error;
        if (!this.cursor) this.renderActions();
      })
      .finally(() => {
        this.pending = undefined;
        this.updateControls();
        if (refocus && this.element.isConnected && !this.element.matches(':focus-within'))
          (
            this.suggestions.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? this.input
          ).focus({
            preventScroll: true,
          });
      });
    this.updateControls();
  }

  private updateControls(): void {
    const busy = !!this.pending;
    this.transcript.setBusy(busy);
    for (const button of this.suggestions.querySelectorAll('button')) button.disabled = busy;
    this.sit.hidden = this.choseSilence;
    const canSend = !!this.cursor && !!this.input.value.trim();
    this.send.disabled = busy || !canSend;
    this.input.readOnly = busy;
  }
}

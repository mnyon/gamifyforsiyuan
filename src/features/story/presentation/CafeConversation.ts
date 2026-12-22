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
import { cafeButton, CafeTranscript } from './CafeTranscript.js';
import { CafeReplyReview } from './CafeReplyReview.js';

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
  private readonly actions = document.createElement('div');
  private readonly input = document.createElement('textarea');
  private readonly send = document.createElement('button');
  private readonly status = document.createElement('div');
  private readonly transcript: CafeTranscript;
  private readonly review?: CafeReplyReview;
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
    onCollapse: () => void,
    draft: string,
    reply?: CafeReply,
  ) {
    this.element.className = 'cafe-conversation';
    this.visit = new CafeJournalVisit(journal, this.visitId, Date.now(), createUuid);
    this.transcript = new CafeTranscript(this.visitId, (visitId, entryId) => {
      this.perform(async () => {
        this.visits = await this.visit.forget(visitId, entryId);
        this.transcript.update(this.visits, false);
      }, '记录暂时无法删除。');
    });
    const toolbar = document.createElement('div');
    toolbar.className = 'cafe-conversation-toolbar';
    toolbar.append(this.transcript.managementControl, cafeButton('收起对话', onCollapse));
    this.actions.className = 'story-dialogue-actions';
    const form = document.createElement('form');
    form.className = 'cafe-conversation-compose';
    this.input.rows = 2;
    this.input.value = draft;
    this.input.placeholder = '想说点什么？';
    this.input.setAttribute('aria-label', '对少女说');
    this.input.setAttribute('aria-describedby', 'cafe-conversation-input-hint');
    this.input.oninput = () => this.updateControls();
    this.send.type = 'submit';
    this.send.textContent = '说出来';
    form.append(this.input, this.send);
    form.onsubmit = (event) => {
      event.preventDefault();
      this.say();
    };
    const hint = document.createElement('div');
    hint.id = 'cafe-conversation-input-hint';
    hint.className = 'cafe-conversation-hint';
    hint.textContent = '「说出来」只保存在本机。想听她接着说，可以选一句回应。';
    this.status.setAttribute('role', 'status');
    this.element.append(toolbar, this.transcript.element, this.actions, form);
    if (reply) {
      const review = new CafeReplyReview(
        reply,
        () => {
          review.show(this.input.value, this.visit.entries(this.visits));
          this.updateControls();
        },
        () => this.requestReply(review),
        () => {
          review.close();
          this.updateControls();
          this.input.focus({ preventScroll: true });
        },
      );
      this.review = review;
      form.append(review.openButton);
      this.element.append(review.element);
    }
    this.element.append(hint, this.status);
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
      (this.actions.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? this.input).focus({
        preventScroll: true,
      });
  }

  private say(): void {
    const text = this.input.value;
    if (!text.trim() || !this.cursor) return;
    this.perform(async () => {
      await this.record([{ kind: 'player', text }]);
      this.input.value = '';
      if (this.element.isConnected) this.input.focus({ preventScroll: true });
    }, '这句话暂时存不下来，已经留在输入框里。');
  }

  private requestReply(review: CafeReplyReview): void {
    this.perform(
      async () => {
        const { text, reply } = await review.generate(this.visit.entries(this.visit.read()));
        await this.record([
          { kind: 'player', text },
          { kind: 'girl', text: reply },
        ]);
        review.close();
        this.input.value = '';
        if (this.element.isConnected) this.input.focus({ preventScroll: true });
      },
      () =>
        review.hasReply
          ? '她已回应。记录暂时没能保存，可以重试保存。'
          : '这一轮没有收到回复。草稿还在，也可以返回编辑并仅保存在本机。',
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
    this.actions.replaceChildren();
    if (!current) {
      const opening = this.opening;
      if (opening)
        this.actions.append(
          cafeButton('重试', () => this.advance({ dialogue: opening, index: 0 })),
        );
      return;
    }
    const { dialogue, index, previous } = current;
    if (index + 1 < dialogue.lines.length) {
      this.actions.append(cafeButton('继续', () => this.advance({ ...current, index: index + 1 })));
    } else {
      for (const choice of dialogue.choices) {
        const button = cafeButton(choice.label, () => {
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
        button.className = 'story-choice';
        this.actions.append(button);
      }
      const topics = [...(dialogue.guildTopics ?? [])];
      if (dialogue.writingTopic) topics.unshift(dialogue.writingTopic);
      for (const topic of topics) {
        const button = cafeButton(topic.label, () => {
          this.perform(async () =>
            this.show(
              { dialogue: topic.dialogue, index: 0, previous: current },
              { kind: 'player', text: topic.label },
            ),
          );
        });
        button.className = 'story-guild-topic';
        this.actions.append(button);
      }
    }
    if (previous)
      this.actions.append(
        cafeButton('返回交谈', () => {
          this.cursor = previous;
          this.showPortrait(previous.dialogue.lines[previous.index].sprite);
          this.renderActions();
          this.actions.querySelector('button')?.focus({ preventScroll: true });
        }),
      );
    this.actions.append(this.sit);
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
    const refocus = this.actions.matches(':focus-within');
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
            this.actions.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? this.input
          ).focus({
            preventScroll: true,
          });
      });
    this.updateControls();
  }

  private updateControls(): void {
    const busy = !!this.pending;
    const reviewing = this.review?.element.hidden === false;
    this.transcript.setBusy(busy || reviewing);
    for (const button of this.actions.querySelectorAll('button'))
      button.disabled = busy || reviewing;
    this.sit.hidden = this.choseSilence;
    const canSend = !!this.cursor && !!this.input.value.trim();
    this.send.disabled = busy || reviewing || !canSend;
    this.input.readOnly = busy || reviewing;
    this.review?.update(busy, canSend);
  }
}

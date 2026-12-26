import { createUuid } from '../../progress/domain/uuid.js';
import { CafeChat, type CafeChatContext, type CafeChatDeps } from '../application/CafeChat.js';
import type { CafeVisit } from '../application/CafeJournal.js';
import type { CafePreferences } from '../application/CafeChatPorts.js';
import type { StoryPortraitVisual } from '../application/StoryContent.js';
import { cafeButton, CafeTranscript, type CafeTranscriptTrace } from './CafeTranscript.js';
import { describeCafeTrace } from './CafeTraceCopy.js';

function reactionSprite(expression: string): StoryPortraitVisual {
  return { character: 'cafe-regular', pose: 'bust', expression };
}

export type CafeConversationDeps = Omit<CafeChatDeps, 'newId'> & { newId?: () => string };

/** Holds one cafe visit: free conversation, local reactions, memory and visibility settings. */
export class CafeConversation {
  readonly element = document.createElement('div');
  private readonly chat: CafeChat;
  private readonly actions = document.createElement('div');
  private readonly input = document.createElement('textarea');
  private readonly send = document.createElement('button');
  private readonly replyToggle = document.createElement('input');
  private readonly visibility = document.createElement('div');
  private readonly visibilityButton: HTMLButtonElement;
  private readonly memoryToggle = document.createElement('input');
  private readonly windowToggle = document.createElement('input');
  private readonly status = document.createElement('div');
  private readonly hint = document.createElement('div');
  private readonly transcript: CafeTranscript;
  private readonly sit = cafeButton('安静坐一会儿', () => this.sitQuietly());
  private visits: readonly CafeVisit[] = [];
  private pending?: Promise<void>;
  private choseSilence = false;
  private preferences: CafePreferences;

  constructor(
    deps: CafeConversationDeps,
    private readonly showPortrait: (sprite?: StoryPortraitVisual) => void,
    onCollapse: () => void,
    draft: string,
  ) {
    this.chat = new CafeChat({ ...deps, newId: deps.newId ?? createUuid }, createUuid());
    this.preferences = deps.preferences.read();
    this.element.className = 'cafe-conversation';
    this.transcript = new CafeTranscript(this.chat.visitId, (visitId, entryId) => {
      this.perform(async () => {
        this.visits = await this.chat.forget(visitId, entryId);
        this.transcript.update(this.visits, false, this.traceViews());
      }, '记录暂时无法删除。');
    });
    const toolbar = document.createElement('div');
    toolbar.className = 'cafe-conversation-toolbar';
    this.visibilityButton = cafeButton('她能看到什么', () => this.toggleVisibility());
    this.visibilityButton.setAttribute('aria-expanded', 'false');
    this.visibilityButton.setAttribute('aria-controls', 'cafe-visibility');
    toolbar.append(
      this.transcript.managementControl,
      this.visibilityButton,
      cafeButton('收起对话', onCollapse),
    );
    this.visibility.id = 'cafe-visibility';
    this.visibility.className = 'cafe-visibility';
    this.visibility.hidden = true;
    const note = document.createElement('p');
    note.textContent = '本轮输入总会带上。';
    const memoryLabel = document.createElement('label');
    this.memoryToggle.type = 'checkbox';
    this.memoryToggle.onchange = () =>
      this.savePreferences(
        { ...this.preferences, shareMemory: this.memoryToggle.checked },
        () => (this.memoryToggle.checked = this.preferences.shareMemory),
      );
    memoryLabel.append(this.memoryToggle, ' 她的记忆');
    const windowLabel = document.createElement('label');
    this.windowToggle.type = 'checkbox';
    this.windowToggle.onchange = () =>
      this.savePreferences(
        { ...this.preferences, shareReadingWindow: this.windowToggle.checked },
        () => (this.windowToggle.checked = this.preferences.shareReadingWindow),
      );
    windowLabel.append(this.windowToggle, ' 最近读写的页面');
    this.visibility.append(note, memoryLabel, windowLabel);
    this.actions.className = 'story-dialogue-actions';
    this.actions.append(this.sit);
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
    const replyLabel = document.createElement('label');
    replyLabel.className = 'cafe-reply-toggle';
    this.replyToggle.type = 'checkbox';
    this.replyToggle.onchange = () =>
      this.savePreferences(
        { ...this.preferences, replyEnabled: this.replyToggle.checked },
        () => (this.replyToggle.checked = this.preferences.replyEnabled),
      );
    replyLabel.append(this.replyToggle, ' 请她回应');
    form.append(this.input, this.send, replyLabel);
    form.onsubmit = (event) => {
      event.preventDefault();
      this.say();
    };
    this.hint.id = 'cafe-conversation-input-hint';
    this.hint.className = 'cafe-conversation-hint';
    this.status.setAttribute('role', 'status');
    this.element.append(
      toolbar,
      this.visibility,
      this.transcript.element,
      this.actions,
      form,
      this.hint,
      this.status,
    );
    this.syncPreferences();
    this.updateControls();
  }

  get draft(): string {
    return this.input.value;
  }

  get settled(): Promise<void> | undefined {
    return this.pending;
  }

  start(context: CafeChatContext = {}): void {
    this.perform(async () => {
      this.visits = await this.chat.start(context);
      this.transcript.update(this.visits, true, this.traceViews());
      this.showLatestPortrait();
    }, '咖啡屋暂时没能打开这次来访。');
  }

  restore(focus = false): void {
    this.showLatestPortrait();
    this.transcript.update(this.visits, true, this.traceViews());
    if (focus)
      (this.actions.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? this.input).focus({
        preventScroll: true,
      });
  }

  private say(): void {
    const text = this.input.value;
    if (!text.trim() || this.pending) return;
    this.perform(async () => {
      const result = await this.chat.say(text);
      this.visits = result.visits;
      this.input.value = '';
      this.transcript.update(this.visits, true, this.traceViews());
      if (result.reaction) this.showPortrait(reactionSprite(result.reaction.expression));
      if (result.modelFailed)
        this.status.textContent = '模型暂时没有回应，她先用自己的方式回应了你。';
      if (this.element.isConnected) this.input.focus({ preventScroll: true });
    }, '这句话暂时存不下来，已经留在输入框里。');
  }

  private sitQuietly(): void {
    this.perform(async () => {
      this.visits = await this.chat.sitQuietly();
      this.choseSilence = true;
      this.transcript.update(this.visits, true, this.traceViews());
      if (this.element.isConnected) this.transcript.element.focus({ preventScroll: true });
    });
  }

  private toggleVisibility(): void {
    this.visibility.hidden = !this.visibility.hidden;
    this.visibilityButton.setAttribute('aria-expanded', String(!this.visibility.hidden));
  }

  private savePreferences(next: CafePreferences, revert: () => void): void {
    this.perform(
      async () => {
        await this.chat.savePreferences(next);
        this.preferences = next;
        this.syncPreferences();
      },
      () => {
        revert();
        this.syncPreferences();
        return '设置暂时没能保存。';
      },
    );
  }

  private syncPreferences(): void {
    this.replyToggle.checked = this.preferences.replyEnabled;
    this.memoryToggle.checked = this.preferences.shareMemory;
    this.windowToggle.checked = this.preferences.shareReadingWindow;
    this.hint.textContent = this.preferences.replyEnabled
      ? '「说出来」只保存在本机。她会用自己的方式回应你；「她能看到什么」可以调整她能看到的内容。'
      : '「说出来」只保存在本机。打开「请她回应」，她会用自己的方式回应你。';
  }

  private showLatestPortrait(): void {
    const last = [...this.chat.currentEntries].reverse().find((entry) => entry.expression);
    this.showPortrait(last?.expression ? reactionSprite(last.expression) : undefined);
  }

  private traceViews(): readonly CafeTranscriptTrace[] {
    const memories = this.chat.memoryList();
    const pages = this.chat.pageList();
    return this.chat.traceList().map((trace) => ({
      entryId: trace.entryId,
      lines: describeCafeTrace(trace, memories, pages),
    }));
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
    this.transcript.setBusy(busy);
    for (const button of this.actions.querySelectorAll('button')) button.disabled = busy;
    this.sit.hidden = this.choseSilence;
    this.send.disabled = busy || !this.input.value.trim();
    this.input.readOnly = busy;
    this.replyToggle.disabled = busy;
    this.memoryToggle.disabled = busy;
    this.windowToggle.disabled = busy;
    this.visibilityButton.disabled = busy;
  }
}

import { createUuid } from '../../progress/domain/uuid.js';
import { CafeChat, type CafeChatContext, type CafeChatDeps } from '../application/CafeChat.js';
import type { CafeVisit } from '../application/CafeJournal.js';
import type { CafePreferences } from '../application/CafeChatPorts.js';
import type { StoryPortraitVisual } from '../application/StoryContent.js';
import { cafeRecallImportance } from '../domain/CafeReaction.js';
import {
  cafeButton,
  CafeEchoStream,
  type CafeEchoMemory,
  type CafeEchoTrace,
} from './CafeEchoStream.js';
import { describeCafeTrace } from './CafeTraceCopy.js';

function reactionSprite(expression: string): StoryPortraitVisual {
  return { character: 'cafe-regular', pose: 'bust', expression };
}

function shorten(text: string, limit: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > limit ? clean.slice(0, limit) + '…' : clean;
}

const quietStatus = '雨声很轻，她安静地坐着。';
const idleStatus = '她合上书，正在看雨。';

export type CafeConversationDeps = Omit<CafeChatDeps, 'newId'> & { newId?: () => string };

/** Her corner: status, echo stream and low-pressure controls for one cafe visit. */
export class CafeConversation {
  readonly element = document.createElement('div');
  private readonly chat: CafeChat;
  private readonly statusMain = document.createElement('span');
  private readonly statusExtra = document.createElement('span');
  private readonly visibility = document.createElement('div');
  private readonly visibilityButton: HTMLButtonElement;
  private readonly memoryToggle = document.createElement('input');
  private readonly windowToggle = document.createElement('input');
  private readonly preview = document.createElement('div');
  private readonly echo: CafeEchoStream;
  private readonly actions = document.createElement('div');
  private readonly sit = cafeButton('安静坐一会儿', () => this.sitQuietly());
  private readonly status = document.createElement('div');
  private visits: readonly CafeVisit[] = [];
  private pending?: Promise<void>;
  private choseSilence = false;
  private preferences: CafePreferences;

  constructor(
    deps: CafeConversationDeps,
    private readonly showPortrait: (sprite?: StoryPortraitVisual) => void,
    onCollapse: () => void,
  ) {
    this.chat = new CafeChat({ ...deps, newId: deps.newId ?? createUuid }, createUuid());
    this.preferences = deps.preferences.read();
    this.element.className = 'cafe-conversation';
    const header = document.createElement('header');
    header.className = 'cafe-corner-header';
    const title = document.createElement('span');
    title.className = 'cafe-corner-title';
    title.textContent = '她的角落';
    const tools = document.createElement('div');
    tools.className = 'cafe-corner-tools';
    this.visibilityButton = cafeButton('她能看到什么', () => this.toggleVisibility());
    this.visibilityButton.className = 'cafe-text-button';
    this.visibilityButton.setAttribute('aria-expanded', 'false');
    this.visibilityButton.setAttribute('aria-controls', 'cafe-visibility');
    const collapse = cafeButton('收起她的角落', onCollapse);
    collapse.className = 'cafe-text-button';
    tools.append(this.visibilityButton, collapse);
    header.append(title, tools);

    const statusLine = document.createElement('p');
    statusLine.className = 'cafe-status';
    statusLine.setAttribute('aria-live', 'polite');
    this.statusMain.className = 'cafe-status-main';
    this.statusExtra.className = 'cafe-status-extra';
    this.statusExtra.hidden = true;
    statusLine.append(this.statusMain, this.statusExtra);

    this.visibility.id = 'cafe-visibility';
    this.visibility.className = 'cafe-visibility';
    this.visibility.hidden = true;
    const note = document.createElement('p');
    note.className = 'cafe-visibility-note';
    note.textContent = '这些内容只保存在本机，以后接入模型时也按这个范围发送。';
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
    this.preview.className = 'cafe-visibility-preview';
    this.visibility.append(note, memoryLabel, windowLabel, this.preview);

    this.echo = new CafeEchoStream(this.chat.visitId);
    this.actions.className = 'cafe-actions';
    this.sit.className = 'cafe-sit';
    this.actions.append(this.sit);
    this.status.className = 'cafe-conversation-status';
    this.status.setAttribute('role', 'status');
    this.element.append(
      header,
      statusLine,
      this.visibility,
      this.echo.element,
      this.actions,
      this.status,
    );
    this.syncPreferences();
    this.updateStatus();
    this.updateControls();
  }

  get settled(): Promise<void> | undefined {
    return this.pending;
  }

  start(context: CafeChatContext = {}): void {
    this.perform(async () => {
      this.visits = await this.chat.start(context);
      this.render(true);
      this.showLatestPortrait();
    }, '咖啡屋暂时没能打开这次来访。');
  }

  restore(focus = false): void {
    this.showLatestPortrait();
    this.render(true);
    if (focus) this.echo.focus();
  }

  private sitQuietly(): void {
    this.perform(async () => {
      this.visits = await this.chat.sitQuietly();
      this.choseSilence = true;
      this.render(true);
      if (this.element.isConnected) this.echo.focus();
    });
  }

  private render(followLatest: boolean): void {
    this.echo.update(this.visits, followLatest, this.traceViews(), this.memoryEcho());
    this.updateStatus();
    if (!this.visibility.hidden) this.updateVisibilityPreview();
    this.updateControls();
  }

  private updateStatus(): void {
    const pages = this.chat.pageList();
    this.statusMain.textContent = this.choseSilence
      ? quietStatus
      : pages.length
        ? `她正看着《${pages[0].title}》`
        : idleStatus;
    const prior = this.visits.filter(
      (visit) => visit.id !== this.chat.visitId && visit.entries.length > 0,
    );
    const last = prior.length ? Math.max(...prior.map(({ startedAt }) => startedAt)) : undefined;
    const days = last === undefined ? 0 : Math.floor((Date.now() - last) / 86_400_000);
    this.statusExtra.hidden = days < 1;
    this.statusExtra.textContent = days >= 1 ? `她等了你${days}天。` : '';
  }

  private memoryEcho(): CafeEchoMemory | undefined {
    const entries = this.chat.currentEntries;
    const recallIndex = entries.findIndex((entry) => entry.event === 'moment:recall');
    if (recallIndex === -1) return undefined;
    const memory = [...this.chat.memoryList()]
      .filter(
        (entry) =>
          entry.visitId !== this.chat.visitId &&
          entry.importance >= cafeRecallImportance &&
          (entry.kind === 'player-word' || entry.kind === 'note'),
      )
      .sort(
        (left, right) => right.createdAt - left.createdAt || right.importance - left.importance,
      )[0];
    if (!memory) return undefined;
    const anchor = entries[recallIndex + 1] ?? entries[recallIndex];
    if (memory.kind === 'note' || memory.pageId) {
      const title =
        (memory.pageId
          ? this.chat.pageList().find((page) => page.pageId === memory.pageId)?.title
          : undefined) ??
        memory.text.split('：')[0] ??
        memory.text;
      return { afterEntryId: anchor.id, text: `《${title}》` };
    }
    return { afterEntryId: anchor.id, text: `「${shorten(memory.text, 60)}」` };
  }

  private traceViews(): readonly CafeEchoTrace[] {
    const memories = this.chat.memoryList();
    const pages = this.chat.pageList();
    return this.chat.traceList().map((trace) => ({
      entryId: trace.entryId,
      lines: describeCafeTrace(trace, memories, pages),
    }));
  }

  private toggleVisibility(): void {
    this.visibility.hidden = !this.visibility.hidden;
    this.visibilityButton.setAttribute('aria-expanded', String(!this.visibility.hidden));
    if (!this.visibility.hidden) this.updateVisibilityPreview();
  }

  private updateVisibilityPreview(): void {
    this.preview.replaceChildren();
    const memoryBlock = this.block('她的记忆');
    if (!this.preferences.shareMemory) memoryBlock.append(this.line('已关闭。'));
    else {
      const memories = [...this.chat.memoryList()].sort((a, b) => b.createdAt - a.createdAt);
      memoryBlock.append(this.line(`共 ${memories.length} 条`));
      for (const entry of memories.slice(0, 2))
        memoryBlock.append(this.line(shorten(entry.text, 36)));
    }
    const pageBlock = this.block('最近读写的页面');
    const pages = this.chat.pageList();
    if (!this.preferences.shareReadingWindow) pageBlock.append(this.line('已关闭。'));
    else if (!pages.length) pageBlock.append(this.line('她现在没有看到页面。'));
    else
      for (const page of pages.slice(0, 3))
        pageBlock.append(
          this.line(`《${page.title}》${page.text ? '：' + shorten(page.text, 36) : ''}`),
        );
    this.preview.append(memoryBlock, pageBlock);
  }

  private block(title: string): HTMLElement {
    const block = document.createElement('div');
    block.className = 'cafe-visibility-block';
    const heading = document.createElement('strong');
    heading.textContent = title;
    block.append(heading);
    return block;
  }

  private line(text: string): HTMLElement {
    const line = document.createElement('p');
    line.textContent = text;
    return line;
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
    this.memoryToggle.checked = this.preferences.shareMemory;
    this.windowToggle.checked = this.preferences.shareReadingWindow;
    this.visibilityButton.hidden = !this.preferences.developerTools;
    if (!this.preferences.developerTools) {
      this.visibility.hidden = true;
      this.visibilityButton.setAttribute('aria-expanded', 'false');
    }
    if (!this.visibility.hidden) this.updateVisibilityPreview();
  }

  private showLatestPortrait(): void {
    const last = [...this.chat.currentEntries].reverse().find((entry) => entry.expression);
    this.showPortrait(last?.expression ? reactionSprite(last.expression) : undefined);
  }

  private perform(
    work: () => Promise<void>,
    error: string | (() => string) = '刚才的交谈暂时存不下来，可以重试。',
  ): void {
    if (this.pending) return;
    this.status.textContent = '';
    this.pending = Promise.resolve()
      .then(work)
      .catch(() => {
        this.status.textContent = typeof error === 'function' ? error() : error;
      })
      .finally(() => {
        this.pending = undefined;
        this.updateControls();
      });
    this.updateControls();
  }

  private updateControls(): void {
    const busy = !!this.pending;
    this.sit.hidden = this.choseSilence;
    this.sit.disabled = busy || this.choseSilence;
    this.actions.hidden = this.choseSilence;
    this.visibilityButton.disabled = busy;
    this.memoryToggle.disabled = busy;
    this.windowToggle.disabled = busy;
  }
}

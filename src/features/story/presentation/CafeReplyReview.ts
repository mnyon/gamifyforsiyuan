import type { CafeEntry } from '../application/CafeJournal.js';
import type { CafeReply, CafeReplyTurn } from '../application/CafeReply.js';
import { cafeButton } from './CafeTranscript.js';

/** One confirmation covers precisely the draft and the optional lines shown here. */
export class CafeReplyReview {
  readonly element = document.createElement('div');
  readonly openButton: HTMLButtonElement;
  private readonly confirm: HTMLButtonElement;
  private readonly back: HTMLButtonElement;
  private readonly include = document.createElement('input');
  private readonly label = document.createElement('label');
  private readonly excerpt = document.createElement('pre');
  private readonly draft = document.createElement('p');
  private context: readonly CafeEntry[] = [];
  private reply?: string;

  constructor(
    private readonly generateReply: CafeReply,
    onOpen: () => void,
    onConfirm: () => void,
    onBack: () => void,
  ) {
    this.openButton = cafeButton('用思源 AI 回应', onOpen);
    this.confirm = cafeButton('确认发送', onConfirm);
    this.back = cafeButton('返回编辑', onBack);
    this.element.hidden = true;
    this.element.className = 'cafe-reply-review';
    this.element.setAttribute('role', 'group');
    this.element.setAttribute('aria-label', '确认发送给思源 AI');
    const notice = document.createElement('p');
    notice.textContent =
      '思源的编辑模型可以让她回应得更具体。文字会发给思源设置中的模型服务，请按你愿意分享的范围选择。';
    this.include.type = 'checkbox';
    this.include.onchange = () => {
      this.excerpt.hidden = !this.include.checked;
    };
    this.label.append(this.include, ' 附上这次来访最近几句');
    this.draft.className = 'cafe-reply-draft';
    this.excerpt.className = 'cafe-reply-excerpt';
    const actions = document.createElement('div');
    actions.className = 'story-dialogue-actions';
    actions.append(this.confirm, this.back);
    this.element.append(notice, this.draft, this.label, this.excerpt, actions);
  }

  show(text: string, entries: readonly CafeEntry[]): void {
    this.draft.textContent = text;
    this.context = entries.filter(({ kind }) => kind !== 'action').slice(-4);
    this.include.checked = false;
    this.label.hidden = !this.context.length;
    this.excerpt.hidden = true;
    this.excerpt.textContent = this.lines()
      .map(({ author, text }) => author + '：' + text)
      .join('\n');
    this.confirm.textContent = '确认发送';
    this.element.hidden = false;
    this.back.focus({ preventScroll: true });
  }

  close(): void {
    this.element.hidden = true;
    this.context = [];
    this.draft.textContent = '';
    this.excerpt.textContent = '';
    this.reply = undefined;
  }

  get hasReply(): boolean {
    return this.reply !== undefined;
  }

  async generate(current: readonly CafeEntry[]): Promise<{ text: string; reply: string }> {
    const text = this.draft.textContent ?? '';
    if (this.reply === undefined) {
      if (
        this.include.checked &&
        this.context.some((entry) => !current.some(({ id }) => id === entry.id))
      )
        throw new Error('预览中的来访记录已经变动。');
      this.reply = await this.generateReply({
        text,
        scene: this.include.checked ? this.lines() : [],
      });
    }
    return { text, reply: this.reply };
  }

  update(busy: boolean, canOpen: boolean): void {
    this.openButton.disabled = busy || !canOpen || !this.element.hidden;
    this.confirm.disabled = busy;
    this.back.disabled = busy;
    this.include.disabled = busy || this.hasReply;
    this.confirm.textContent = this.hasReply ? '重试保存' : '确认发送';
    this.back.textContent = this.hasReply ? '放弃这次回复' : '返回编辑';
  }

  private lines(): CafeReplyTurn['scene'] {
    return this.context.map(({ kind, text }) => ({
      author: kind === 'girl' ? '少女' : '你',
      text,
    }));
  }
}

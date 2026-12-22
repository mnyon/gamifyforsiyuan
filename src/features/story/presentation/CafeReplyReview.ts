import type { CafeVisit } from '../application/CafeJournal.js';
import type { CafeReply } from '../application/CafeReply.js';
import {
  cafeReplyMemoryContext,
  sameCafeReplyMemoryContext,
  type CafeReplyMemoryContext,
} from '../application/CafeMemory.js';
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
  private context: CafeReplyMemoryContext = { scene: [], memories: [] };
  private currentVisitId = '';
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
    this.label.append(this.include, ' 附上少女记忆');
    this.draft.className = 'cafe-reply-draft';
    this.excerpt.className = 'cafe-reply-excerpt';
    const actions = document.createElement('div');
    actions.className = 'story-dialogue-actions';
    actions.append(this.confirm, this.back);
    this.element.append(notice, this.draft, this.label, this.excerpt, actions);
  }

  show(text: string, visits: readonly CafeVisit[], currentVisitId: string): void {
    this.draft.textContent = text;
    this.currentVisitId = currentVisitId;
    this.context = cafeReplyMemoryContext(visits, currentVisitId);
    this.include.checked = true;
    this.label.hidden = !this.context.scene.length && !this.context.memories.length;
    this.excerpt.hidden = false;
    this.excerpt.textContent = [
      ...this.context.scene.map(({ author, text }) => author + '：' + text),
      ...this.context.memories.map((memory) => '【记忆】' + memory),
    ].join('\n');
    this.confirm.textContent = '确认发送';
    this.element.hidden = false;
    this.back.focus({ preventScroll: true });
  }

  close(): void {
    this.element.hidden = true;
    this.context = { scene: [], memories: [] };
    this.currentVisitId = '';
    this.draft.textContent = '';
    this.excerpt.textContent = '';
    this.reply = undefined;
  }

  get hasReply(): boolean {
    return this.reply !== undefined;
  }

  async generate(current: readonly CafeVisit[]): Promise<{ text: string; reply: string }> {
    const text = this.draft.textContent ?? '';
    if (this.reply === undefined) {
      if (this.include.checked) {
        const latest = cafeReplyMemoryContext(current, this.currentVisitId);
        if (!sameCafeReplyMemoryContext(this.context, latest))
          throw new Error('预览中的来访记录已经变动。');
      }
      this.reply = await this.generateReply({
        text,
        scene: this.include.checked ? this.context.scene : [],
        memories: this.include.checked ? this.context.memories : [],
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
}

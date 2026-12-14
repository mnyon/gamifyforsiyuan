import type {
  ProgressRecovery,
  ProgressRecoveryCandidate,
  ProgressRecoveryChoice,
  ProgressRecoveryProblem,
} from '../features/progress/application/ProgressRecovery.js';
import { errorMessage } from './elements.js';

const PROBLEM_TEXT: Record<ProgressRecoveryProblem, string> = {
  missing: '文件不存在',
  syntax: 'JSON 语法损坏',
  schema: '格式版本不兼容',
  checksum: '内容校验不一致',
  'backup-invalid': '备份封装损坏',
};
const REASON_TEXT = {
  'missing-main': '主文件缺失，但备份仍然存在。',
  'main-damaged': '主文件无法通过读取校验，但备份仍可用于恢复。',
  'backup-damaged': '主文件可读，但备份已损坏，需要重建备份。',
  'checksum-mismatch': '主文件与备份内容不同，无法判断哪一份是最后一次完整保存。',
} as const;

function rewardsText(candidate: ProgressRecoveryCandidate): string {
  return [
    '排队 ' + candidate.rewards.queued,
    '发送中 ' + candidate.rewards.sending,
    '待核对 ' + candidate.rewards.uncertain,
    '已发送 ' + candidate.rewards.sent,
  ].join(' · ');
}

/** Blocking startup dialog for choosing which intact progress snapshot to rebuild from. */
export class ProgressRecoveryPanel {
  private readonly panel: HTMLElement;
  private readonly reason: HTMLElement;
  private readonly status: HTMLElement;
  private readonly cards: Record<ProgressRecoveryChoice, HTMLElement>;
  private readonly buttons: Record<ProgressRecoveryChoice, HTMLButtonElement>;
  private token = '';
  private busy = false;
  private resolver?: (choice: ProgressRecoveryChoice | null) => void;

  constructor(root: ShadowRoot) {
    this.panel = document.createElement('section');
    this.panel.className = 'progress-recovery';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-labelledby', 'progress-recovery-title');
    this.panel.hidden = true;
    this.panel.innerHTML = `
      <div class="progress-recovery-card">
        <p class="progress-recovery-kicker">启动保护</p>
        <h2 id="progress-recovery-title">需要确认使用哪份进度</h2>
        <p class="progress-recovery-reason"></p>
        <p>插件检测到主文件与备份不能同时通过一致性校验，因此暂停了浏览、奖励和 Habitica 连接。这不是你的操作错误。</p>
        <div class="progress-recovery-candidates">
          <article data-candidate="main"><p class="progress-recovery-name">主进度文件</p><p class="progress-recovery-state"></p><dl></dl><p class="progress-recovery-problem"></p><button type="button" data-source="main">使用主文件恢复</button></article>
          <article data-candidate="backup"><p class="progress-recovery-name">进度备份</p><p class="progress-recovery-state"></p><dl></dl><p class="progress-recovery-problem"></p><button type="button" data-source="backup">使用备份恢复</button></article>
        </div>
        <div class="progress-recovery-safety"><strong>恢复前会先归档两份原始数据并读回验证。</strong><span>恢复过程不会删除原文件；如果写入失败，可以留在此页重试。选择备份时，原本处于“发送中”的奖励会改为“待核对”，不会自动重试 Habitica 请求。</span></div>
        <p class="progress-recovery-status" role="status" aria-live="polite"></p>
      </div>`;
    root.append(this.panel);
    this.reason = this.panel.querySelector('.progress-recovery-reason')!;
    this.status = this.panel.querySelector('.progress-recovery-status')!;
    this.cards = {
      main: this.panel.querySelector('[data-candidate="main"]')!,
      backup: this.panel.querySelector('[data-candidate="backup"]')!,
    };
    this.buttons = {
      main: this.panel.querySelector('[data-source="main"]')!,
      backup: this.panel.querySelector('[data-source="backup"]')!,
    };
    for (const source of ['main', 'backup'] as const)
      this.buttons[source].onclick = () => this.choose(source);
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  request(recovery: ProgressRecovery): Promise<ProgressRecoveryChoice | null> {
    if (this.resolver) return new Promise((resolve) => (this.resolver = resolve));
    const changed = this.token !== recovery.token;
    this.token = recovery.token;
    this.busy = false;
    this.panel.hidden = false;
    this.reason.textContent = REASON_TEXT[recovery.reason];
    this.renderCandidate(this.cards.main, recovery.candidates.main);
    this.renderCandidate(this.cards.backup, recovery.candidates.backup);
    if (changed) this.status.textContent = '';
    this.setButtonsDisabled(false);
    return new Promise((resolve) => (this.resolver = resolve));
  }

  private renderCandidate(card: HTMLElement, candidate: ProgressRecoveryCandidate): void {
    card.classList.toggle('is-unavailable', !candidate.available);
    const state = card.querySelector<HTMLElement>('.progress-recovery-state')!;
    const problem = card.querySelector<HTMLElement>('.progress-recovery-problem')!;
    const list = card.querySelector('dl')!;
    state.textContent = candidate.available ? '可用于恢复' : '不可用';
    problem.textContent = candidate.problem ? PROBLEM_TEXT[candidate.problem] : '';
    const rows: Array<[string, string]> = [
      ['目标', candidate.target === null ? '未设置' : String(candidate.target)],
      ['总进度', String(candidate.total)],
      ['奖励', rewardsText(candidate)],
      ['活动天数', String(candidate.activityDays)],
    ];
    if (candidate.generation !== null) rows.push(['备份代数', String(candidate.generation)]);
    list.replaceChildren(
      ...rows.flatMap(([label, value]) => {
        const term = document.createElement('dt');
        term.textContent = label;
        const detail = document.createElement('dd');
        detail.textContent = value;
        return [term, detail];
      }),
    );
    const button = card.querySelector<HTMLButtonElement>('button')!;
    button.disabled = this.busy || !candidate.available;
    button.title = candidate.available
      ? ''
      : '该文件不可用：' + (candidate.problem ? PROBLEM_TEXT[candidate.problem] : '未知原因');
  }

  private choose(source: ProgressRecoveryChoice): void {
    if (this.busy || !this.resolver || this.buttons[source].disabled) return;
    this.busy = true;
    this.setButtonsDisabled(true);
    this.status.textContent = '正在归档原始文件并重建主进度与备份，请勿关闭窗口……';
    const resolve = this.resolver;
    this.resolver = undefined;
    resolve(source);
  }

  fail(error: unknown): void {
    this.busy = false;
    this.setButtonsDisabled(false);
    this.status.textContent = '恢复失败，原始数据仍保留。请重新选择后再试：' + errorMessage(error);
  }

  close(): void {
    this.panel.hidden = true;
    this.busy = false;
    this.status.textContent = '';
  }

  cancel(): void {
    const resolve = this.resolver;
    this.resolver = undefined;
    this.busy = false;
    this.panel.hidden = true;
    resolve?.(null);
  }

  destroy(): void {
    this.cancel();
    this.buttons.main.onclick = null;
    this.buttons.backup.onclick = null;
    this.panel.remove();
  }

  private setButtonsDisabled(disabled: boolean): void {
    for (const source of ['main', 'backup'] as const) {
      this.buttons[source].disabled =
        disabled || this.cards[source].classList.contains('is-unavailable');
    }
  }
}

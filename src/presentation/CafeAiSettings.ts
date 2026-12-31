import type {
  CafeAiConfigStore,
  CafeAiConnectionTester,
  CafePreferencesStore,
} from '../features/story/application/CafeChatPorts.js';
import { cafeRequestErrorMessage } from '../features/story/application/CafeReply.js';
import {
  cafeAiConfigIssue,
  emptyCafeAiConfig,
  normalizeCafeAiConfig,
  type CafeAiConfig,
} from '../features/story/domain/CafeAiConfig.js';

/** Shared OpenAI-compatible endpoint settings and explicit connection test. */
export class CafeAiSettings {
  readonly element = document.createElement('section');
  private readonly baseUrl: HTMLInputElement;
  private readonly model: HTMLInputElement;
  private readonly apiKey: HTMLInputElement;
  private readonly saveButton: HTMLButtonElement;
  private readonly testButton: HTMLButtonElement;
  private readonly status: HTMLElement;
  private busy = false;
  private refreshSequence = 0;

  constructor(
    private readonly config: CafeAiConfigStore,
    private readonly tester: CafeAiConnectionTester,
    private readonly preferences?: Pick<CafePreferencesStore, 'read'>,
  ) {
    this.element.className = 'cafe-ai-settings';
    this.element.innerHTML = `
      <h2>丰富回应 API</h2>
      <p>用于咖啡屋的「请她用更丰富的话回应」实验功能，支持 OpenAI-compatible 的 Chat Completions 接口。</p>
      <label for="cafe-ai-base-url">Base URL</label>
      <input id="cafe-ai-base-url" name="cafeAiBaseUrl" type="url" inputmode="url" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="https://api.openai.com/v1">
      <label for="cafe-ai-model">模型名称</label>
      <input id="cafe-ai-model" name="cafeAiModel" type="text" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="gpt-4.1-mini">
      <label for="cafe-ai-key">API Key</label>
      <input id="cafe-ai-key" name="cafeAiKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false">
      <p class="privacy">三项配置会以<strong>明文</strong>写入工作空间的 <code>cafe-ai.json</code> 并随思源同步。API Key 在界面中遮罩显示，不进入诊断、日志或咖啡屋导出。</p>
      <div class="cafe-ai-actions">
        <button type="button" data-cafe-ai-save>保存配置</button>
        <button type="button" data-cafe-ai-test>测试连接</button>
      </div>
      <div class="form-status" role="status"></div>
    `;
    this.baseUrl = this.find<HTMLInputElement>('input[name="cafeAiBaseUrl"]');
    this.model = this.find<HTMLInputElement>('input[name="cafeAiModel"]');
    this.apiKey = this.find<HTMLInputElement>('input[name="cafeAiKey"]');
    this.saveButton = this.find<HTMLButtonElement>('[data-cafe-ai-save]');
    this.testButton = this.find<HTMLButtonElement>('[data-cafe-ai-test]');
    this.status = this.find<HTMLElement>('.form-status');
    this.baseUrl.oninput = () => this.clearFieldError(this.baseUrl);
    this.model.oninput = () => this.clearFieldError(this.model);
    this.apiKey.oninput = () => this.clearFieldError(this.apiKey);
    this.saveButton.onclick = () => void this.save();
    this.testButton.onclick = () => void this.test();
    this.element.onkeydown = (event) => {
      if (
        event.key !== 'Enter' ||
        event.defaultPrevented ||
        this.busy ||
        !(event.target instanceof HTMLInputElement)
      )
        return;
      event.preventDefault();
      void this.save();
    };
    void this.refresh();
  }

  async refresh(): Promise<void> {
    const sequence = ++this.refreshSequence;
    this.setBusy(true);
    try {
      const config = await this.config.read();
      if (sequence !== this.refreshSequence) return;
      this.fill(config);
      const configured = cafeAiConfigIssue(config) === undefined;
      const enabled = this.preferences?.read().richReplyEnabled === true;
      this.setStatus(
        configured && !enabled ? 'API 已配置；请在下方开启「请她用更丰富的话回应（实验）」。' : '',
        false,
      );
    } catch {
      if (sequence !== this.refreshSequence) return;
      this.setStatus('无法读取已同步的 API 配置，请检查工作区文件。', true);
    } finally {
      if (sequence === this.refreshSequence) this.setBusy(false);
    }
  }

  private async save(): Promise<void> {
    if (this.busy) return;
    const normalized = normalizeCafeAiConfig(this.read());
    const empty = !normalized.baseUrl && !normalized.model && !normalized.apiKey;
    const value = empty ? emptyCafeAiConfig() : this.validated();
    if (!value) return;
    this.setBusy(true);
    this.setStatus('正在保存……', false);
    try {
      await this.config.write(value);
      const enabled = this.preferences?.read().richReplyEnabled !== false;
      this.setStatus(
        empty
          ? '已清空丰富回应 API 配置。'
          : enabled
            ? '已保存，将随思源工作空间同步。'
            : '已保存，将随思源工作空间同步。请在下方开启「请她用更丰富的话回应（实验）」。',
        false,
      );
    } catch {
      this.setStatus('丰富回应 API 配置暂时没能保存。', true);
    } finally {
      this.setBusy(false);
    }
  }

  private async test(): Promise<void> {
    if (this.busy) return;
    const value = this.validated();
    if (!value) return;
    this.setBusy(true);
    this.setStatus('正在测试连接……', false);
    try {
      await this.tester.test(value);
      this.setStatus('连接成功。', false);
    } catch (error) {
      this.setStatus(cafeRequestErrorMessage(error), true);
    } finally {
      this.setBusy(false);
    }
  }

  private validated(): CafeAiConfig | undefined {
    const value = normalizeCafeAiConfig(this.read());
    const issue = cafeAiConfigIssue(value);
    if (!issue) return value;
    const field = issue.includes('Base URL')
      ? this.baseUrl
      : issue.includes('模型')
        ? this.model
        : this.apiKey;
    field.setAttribute('aria-invalid', 'true');
    this.setStatus(issue, true);
    field.focus();
    return;
  }

  private read(): CafeAiConfig {
    return {
      baseUrl: this.baseUrl.value,
      model: this.model.value,
      apiKey: this.apiKey.value,
    };
  }

  private fill(config: CafeAiConfig): void {
    this.baseUrl.value = config.baseUrl;
    this.model.value = config.model;
    this.apiKey.value = config.apiKey;
    for (const field of [this.baseUrl, this.model, this.apiKey])
      field.removeAttribute('aria-invalid');
  }

  private clearFieldError(field: HTMLInputElement): void {
    field.removeAttribute('aria-invalid');
    if (this.status.hasAttribute('data-error')) this.setStatus('', false);
  }

  private setStatus(text: string, error: boolean): void {
    this.status.textContent = text;
    this.status.toggleAttribute('data-error', error);
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    for (const control of this.element.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
      'input, button',
    ))
      control.disabled = busy;
  }

  private find<T extends Element>(selector: string): T {
    const control = this.element.querySelector<T>(selector);
    if (!control) throw new Error('丰富回应 API 设置控件缺失。');
    return control;
  }
}

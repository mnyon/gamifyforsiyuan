import type { Credentials } from '../features/connection/domain/credentials.js';
import { errorMessage, input, required } from './elements.js';
import type { ViewOptions } from './types.js';

export class ConnectionSettings {
  private readonly guide: HTMLAnchorElement;
  private readonly help: HTMLDetailsElement;

  constructor(
    private readonly form: HTMLFormElement,
    {
      onConnect,
      onSound,
      onExportDiagnostics,
    }: Pick<ViewOptions, 'onConnect' | 'onSound' | 'onExportDiagnostics'>,
  ) {
    form.innerHTML = `
      <h2>连接 Habitica</h2>
      <p>让思源里的行动为你的 Habitica 角色赢得奖励。</p>
      <div class="connection-guide">
        <a href="https://habitica.com/user/settings/api" target="_blank" rel="noopener noreferrer">打开 Habitica API 设置 ↗</a>
        <details class="connection-help">
          <summary aria-label="如何获取连接信息">?</summary>
          <div class="connection-tip">在打开的页面复制 User ID 和 API Token，再回到这里粘贴。</div>
        </details>
      </div>
      <label>User ID<input name="userId" required spellcheck="false" autocomplete="off"></label>
      <label>API Token<input name="token" type="password" required autocomplete="off"></label>
      <label class="sound"><input name="sound" type="checkbox" checked> 完成音效<span>轻巧、短促的回应</span></label>
      <div class="connection-sharing">
        <label class="sound"><input name="syncCredentials" type="checkbox"> 随思源同步连接信息</label>
        <p class="privacy">默认关闭。开启后，User ID 和 API Token 将明文保存在工作空间的插件文件 connection.json 中，随思源数据同步；手机同步后可直接连接。</p>
      </div>
      <button class="primary" type="submit">连接并保存</button>
      <div class="form-status" role="status"></div>
      <p class="privacy">凭据仅用于 Habitica，不上传笔记内容。未开启同步时仅保存在当前设备。</p>
    `;
    this.guide = required(form, 'a');
    this.help = required(form, 'details');
    const helpControl = required(this.help, 'summary');
    const dismissHelp = (event: Event) => {
      if (!event.composedPath().includes(this.help)) this.help.open = false;
    };
    form.onfocusin = dismissHelp;
    form.onpointerdown = dismissHelp;
    this.help.onkeydown = (event) => {
      if (event.key !== 'Escape' || !this.help.open) return;
      event.preventDefault();
      event.stopPropagation();
      this.help.open = false;
      helpControl.focus();
    };

    if (onExportDiagnostics) {
      const exportButton = document.createElement('button');
      exportButton.type = 'button';
      exportButton.textContent = '导出诊断日志';
      exportButton.onclick = onExportDiagnostics;
      form.append(exportButton);
    }
    const userId = input(form, 'userId');
    const token = input(form, 'token');
    const sound = input(form, 'sound');
    const syncCredentials = input(form, 'syncCredentials');
    const status = required(form, '.form-status');
    const submit = required(form, '.primary');
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      this.help.open = false;
      status.removeAttribute('data-error');
      status.textContent = '正在连接……';
      try {
        const name = await onConnect({
          userId: userId.value.trim(),
          token: token.value.trim(),
          sound: sound.checked,
          syncCredentials: syncCredentials.checked,
        });
        status.textContent = name ? `已连接到 Habitica 角色「${name}」` : '已连接到 Habitica';
      } catch (error) {
        status.setAttribute('data-error', '');
        status.textContent = errorMessage(error);
      } finally {
        submit.disabled = false;
      }
    };
    sound.onchange = () => onSound(sound.checked);
  }

  setVisible(show: boolean): void {
    this.form.hidden = !show;
    if (!show) this.help.open = false;
  }

  focusGuide(): void {
    this.guide.focus();
  }

  fill(value: Credentials): void {
    input(this.form, 'userId').value = value.userId || '';
    input(this.form, 'token').value = value.token || '';
    input(this.form, 'sound').checked = value.sound !== false;
    input(this.form, 'syncCredentials').checked = value.syncCredentials === true;
  }
}

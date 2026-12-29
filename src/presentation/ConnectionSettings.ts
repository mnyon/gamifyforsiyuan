import { validCredential, type Credentials } from '../features/connection/domain/credentials.js';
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
      <p>从 Habitica 的 API 设置页复制下面两项，连接后即可领取角色奖励。</p>
      <div class="connection-guide">
        <a href="https://habitica.com/user/settings/api" target="_blank" rel="noopener noreferrer">打开 Habitica API 设置 ↗</a>
        <details class="connection-help">
          <summary aria-label="如何获取连接信息">?</summary>
          <div class="connection-tip">在打开的页面复制 User ID 和 API Token，再回到这里粘贴。</div>
        </details>
      </div>
      <label for="connection-user">User ID（用户 ID）</label>
      <input id="connection-user" name="userId" required spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="user-hint">
      <div id="user-hint" class="credential-hint" role="alert"></div>
      <label for="connection-token">API Token（令牌）</label>
      <input id="connection-token" name="token" type="password" required autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="token-hint">
      <div id="token-hint" class="credential-hint" role="alert"></div>
      <label class="sound"><input name="sound" type="checkbox" checked> 完成音效<span>轻巧、短促的回应</span></label>
      <div class="connection-sharing">
        <label class="sound"><input name="syncCredentials" type="checkbox"> 随思源同步连接信息</label>
        <p class="privacy">默认只保存在本机。开启后，User ID 和 API Token 会以<strong>明文</strong>写入工作空间的 connection.json，并同步到其他设备。</p>
      </div>
      <button class="primary" type="submit">连接并保存</button>
      <div class="form-status" role="status"></div>
      <p class="privacy">连接 Habitica 时不会发送笔记正文。</p>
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
    form.noValidate = true;
    const fields = [
      { field: userId, hint: required(form, '#user-hint'), name: 'User ID' },
      { field: token, hint: required(form, '#token-hint'), name: 'API Token' },
    ];
    for (const { field, hint } of fields) {
      field.oninput = () => {
        field.removeAttribute('aria-invalid');
        hint.textContent = '';
        if (!submit.disabled) status.textContent = '';
      };
    }
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      let firstInvalid: HTMLInputElement | undefined;
      for (const { field, hint, name } of fields) {
        const value = field.value.trim();
        if (validCredential(value)) continue;
        firstInvalid ??= field;
        field.setAttribute('aria-invalid', 'true');
        hint.textContent = value
          ? '格式不符，请重新复制完整的 36 位 ' + name + '。'
          : '请粘贴 ' + name + '。';
      }
      if (firstInvalid) {
        status.textContent = '';
        firstInvalid.focus();
        return;
      }
      submit.disabled = true;
      userId.readOnly = token.readOnly = syncCredentials.disabled = true;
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
        userId.readOnly = token.readOnly = syncCredentials.disabled = false;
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
    for (const field of this.form.querySelectorAll('input[aria-describedby][aria-invalid]'))
      field.removeAttribute('aria-invalid');
    for (const hint of this.form.querySelectorAll('.credential-hint')) hint.textContent = '';
    input(this.form, 'userId').value = value.userId || '';
    input(this.form, 'token').value = value.token || '';
    input(this.form, 'sound').checked = value.sound !== false;
    input(this.form, 'syncCredentials').checked = value.syncCredentials === true;
  }
}

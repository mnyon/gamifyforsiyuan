import { CoinEffect, COIN_SELECTORS } from '../CoinEffect.js';
import { required } from '../elements.js';
import {
  CoinSkinPreferences,
  selectCoinSkin,
  type CoinSkinSnapshot,
} from './CoinSkinPreferences.js';
import {
  coinSkins,
  normalizeCoinSkin,
  resolveCoinSkin,
  type CoinSkinPreference,
  type ResolvedCoinSkin,
} from './skins.js';

export class CoinSkinSettings {
  private saved: CoinSkinPreference;
  private draft: CoinSkinPreference;
  private localSnapshot: CoinSkinSnapshot | null;
  private edited = false;
  private saving = false;
  private readonly trigger: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly field: HTMLElement;
  private readonly counter: HTMLElement;
  private readonly sample: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly status: HTMLElement;
  private readonly preview: CoinEffect;
  private readonly previewTimers = new Set<number>();

  constructor(
    root: ShadowRoot,
    private readonly preferences: CoinSkinPreferences,
    private readonly onApply: (skin: ResolvedCoinSkin) => void,
    private readonly onToggle: (open: boolean) => void,
  ) {
    this.localSnapshot = preferences.readLocal();
    this.saved = this.localSnapshot?.preference ?? normalizeCoinSkin();
    this.draft = this.saved;
    onApply(resolveCoinSkin(this.saved));
    this.trigger = required(root, '.coin-skin-toggle');
    this.panel = required(root, '.coin-skin-settings');
    this.panel.innerHTML = `
      <h3 id="coin-skin-heading">金币外观</h3>
      <div class="coin-skin-choices" role="group" aria-label="皮肤"></div>
      <div class="coin-skin-options"></div>
      <div class="coin-skin-stage">
        <div class="coin-skin-balance"><span class="coin-skin-sample" aria-hidden="true"></span><span><b>83.25</b> 金币</span></div>
        <div class="coin-skin-particles" aria-hidden="true"></div>
        <div class="coin-toast celebrate">获得 1.25 金币</div>
      </div>
      <div class="coin-skin-actions">
        <button type="button" data-preview>播放预览</button>
        <button type="button" data-cancel>取消</button>
        <button type="button" data-apply>应用</button>
      </div><div class="coin-skin-status" role="status"></div>`;
    this.field = required(this.panel, '.coin-skin-particles');
    this.counter = required(this.panel, '.coin-skin-balance b');
    this.sample = required(this.panel, '.coin-skin-sample');
    this.toast = required(this.panel, COIN_SELECTORS.toast);
    this.status = required(this.panel, '.coin-skin-status');
    this.preview = new CoinEffect(
      {
        root,
        later: (callback, delay) => {
          const id = window.setTimeout(() => {
            this.previewTimers.delete(id);
            callback();
          }, delay);
          this.previewTimers.add(id);
          return id;
        },
      },
      this.field,
      true,
    );
    const choices = required(this.panel, '.coin-skin-choices');
    for (const skin of coinSkins) {
      const button = document.createElement('button');
      button.type = 'button';
      const icon = this.face(resolveCoinSkin({ id: skin.id, options: {} }));
      icon.setAttribute('aria-hidden', 'true');
      button.append(icon, skin.label);
      button.dataset.skin = skin.id;
      button.onclick = () => {
        if (this.draft.id === skin.id) return;
        this.edited = true;
        this.draft = skin.id === this.saved.id ? this.saved : normalizeCoinSkin({ id: skin.id });
        this.renderControls();
        this.renderSample();
      };
      choices.append(button);
    }
    this.trigger.onclick = () => {
      if (this.close()) {
        this.trigger.focus();
        return;
      }
      this.draft = this.saved;
      this.status.textContent = '';
      this.panel.hidden = false;
      this.trigger.setAttribute('aria-expanded', 'true');
      this.onToggle(true);
      this.renderControls();
      this.renderSample();
      required(this.panel, '[aria-pressed="true"]').focus();
    };
    required(this.panel, '[data-preview]').onclick = () => this.play();
    required(this.panel, '[data-cancel]').onclick = () => {
      this.close();
      this.trigger.focus();
    };
    const apply = this.panel.querySelector<HTMLButtonElement>('[data-apply]');
    if (!apply) throw Error('缺少界面元素：[data-apply]');
    apply.onclick = () => void this.apply(apply);
  }

  get isOpen() {
    return !this.panel.hidden;
  }

  async restore() {
    const local = this.localSnapshot;
    const shared = await this.preferences.readShared();
    if (this.edited || this.saving) return;
    const selection = selectCoinSkin(local, shared);
    if (!selection) return;
    this.adopt(selection.snapshot);
    this.preferences.cache(selection.snapshot);
    if (selection.syncShared)
      await this.preferences.writeShared(selection.snapshot).catch(() => {});
  }

  close(restoreFocus = false) {
    if (this.panel.hidden) return false;
    this.stopPreview();
    this.panel.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.onToggle(false);
    if (restoreFocus) this.trigger.focus();
    return true;
  }

  private face(skin: ResolvedCoinSkin, index = 0) {
    const icon = document.createElement('span');
    icon.className = 'coin-skin-face';
    skin.decorate(icon, index);
    icon.append(skin.createFace(document, index));
    return icon;
  }

  private renderControls() {
    for (const button of this.panel.querySelectorAll<HTMLElement>('[data-skin]')) {
      button.setAttribute('aria-pressed', String(button.dataset.skin === this.draft.id));
    }
    const controls = required(this.panel, '.coin-skin-options');
    controls.replaceChildren();
    const skin = coinSkins.find(({ id }) => id === this.draft.id);
    for (const control of skin?.controls ?? []) {
      const row = document.createElement('div');
      row.className = 'coin-skin-option';
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', control.label);
      const caption = document.createElement('span');
      caption.textContent = control.label;
      row.append(caption);
      for (const choice of control.choices) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = choice.label;
        if (choice.swatch) {
          button.style.setProperty('--swatch', choice.swatch);
          button.classList.add('coin-skin-swatch');
        }
        button.setAttribute('aria-pressed', String(this.draft.options[control.id] === choice.id));
        button.onclick = () => {
          this.edited = true;
          this.draft = {
            id: this.draft.id,
            options: { ...this.draft.options, [control.id]: choice.id },
          };
          row.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
          button.setAttribute('aria-pressed', 'true');
          this.renderSample();
        };
        row.append(button);
      }
      controls.append(row);
    }
  }

  private adopt(value: CoinSkinSnapshot) {
    this.saved = value.preference;
    if (!this.isOpen) this.draft = this.saved;
    this.onApply(resolveCoinSkin(this.saved));
    if (this.isOpen) {
      this.renderControls();
      this.renderSample();
    }
  }

  private async apply(button: HTMLButtonElement) {
    if (this.saving) return;
    this.edited = true;
    this.saving = true;
    button.disabled = true;
    this.status.textContent = '正在保存……';
    try {
      const result = await this.preferences.save(this.draft);
      this.saved = result.snapshot.preference;
      this.localSnapshot = result.local ? result.snapshot : this.localSnapshot;
      this.draft = this.saved;
      this.onApply(resolveCoinSkin(this.saved));
      if (result.local && result.shared) {
        this.close();
        this.trigger.focus();
        return;
      }
      this.status.textContent = result.shared
        ? '已同步保存，但本机缓存写入失败。'
        : '已保存在当前设备，但未能写入工作空间同步文件。';
    } catch {
      this.status.textContent = '无法保存金币外观，请重试。';
    } finally {
      this.saving = false;
      button.disabled = false;
    }
  }

  private stopPreview() {
    for (const id of this.previewTimers) window.clearTimeout(id);
    this.previewTimers.clear();
    this.field.replaceChildren();
    for (const animation of this.counter.getAnimations()) animation.cancel();
    this.counter.textContent = '83.25';
  }

  private renderSample() {
    this.stopPreview();
    const skin = resolveCoinSkin(this.draft);
    this.sample.replaceChildren(
      ...Array.from({ length: skin.variantCount }, (_, index) => this.face(skin, index)),
    );
    skin.decorate(this.toast);
  }

  private play() {
    this.stopPreview();
    const skin = resolveCoinSkin(this.draft);
    const bounds = this.field.getBoundingClientRect();
    const target = this.counter.getBoundingClientRect();
    const origin = { x: bounds.width / 2, y: 120 };
    this.counter.textContent = '84.50';
    this.preview.loot('+1.25 金币', origin, skin);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const end = {
      x: target.left + target.width / 2 - bounds.left,
      y: target.top + target.height / 2 - bounds.top,
    };
    this.preview.burst({ origin, end, counter: this.counter }, skin);
  }
}

import { CoinEffect, COIN_SELECTORS } from '../CoinEffect.js';
import { required } from '../elements.js';
import { coinSkins, normalizeCoinSkin, resolveCoinSkin, type ResolvedCoinSkin } from './skins.js';

const STORAGE_KEY = 'gamify-for-siyuan:coinSkin';

function readPreference() {
  try {
    return normalizeCoinSkin(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return normalizeCoinSkin();
  }
}

export class CoinSkinSettings {
  private saved = readPreference();
  private draft = this.saved;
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
    onApply: (skin: ResolvedCoinSkin) => void,
    private readonly onToggle: (open: boolean) => void,
  ) {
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
    required(this.panel, '[data-apply]').onclick = () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.draft));
      } catch {
        this.status.textContent = '无法保存金币外观，请重试。';
        return;
      }
      this.saved = this.draft;
      onApply(resolveCoinSkin(this.saved));
      this.close();
      this.trigger.focus();
    };
  }

  get isOpen() {
    return !this.panel.hidden;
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

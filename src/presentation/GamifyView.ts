/**
 * Main plugin shell and Shadow DOM view.
 *
 * Builds the character card, settings, scene entries and feature slots, then
 * exposes narrow update methods consumed by the plugin composition root.
 */
import { required, input, errorMessage } from './elements.js';
import type { Credentials } from '../features/connection/domain/credentials.js';
import type { ProgressState } from '../features/progress/domain/types.js';
import type { CompanionUser } from '../features/companion/domain/types.js';
import type {
  AdventureOptions,
  AdventureSnapshot,
} from '../features/companion/presentation/AdventureView.js';
import type {
  Point,
  FeedbackContext,
  CaretFollower,
  ViewOptions,
  ViewSnapshot,
  ViewDiagnosticEvent,
} from './types.js';
import { AdventureView } from '../features/companion/presentation/AdventureView.js';
import { HABITICA_ICON } from './icon.js';
export const STAR_ICON = HABITICA_ICON;

const MAP_ART = `<svg viewBox="0 0 64 64" aria-hidden="true" shape-rendering="crispEdges">
  <path d="M8 13h5v39H8zM51 13h5v39h-5z" fill="#6d4630"/>
  <path d="M11 15h42v35H11z" fill="#c89356"/>
  <path d="M14 17h36v31H14z" fill="#e8c98d"/>
  <path d="M17 21h8v5h-8zM30 19h10v7H30zM20 38h9v6h-9zM37 37h9v5h-9z" fill="#c69154"/>
  <path d="M16 31c7-2 9 3 15 1s10-5 17-1" fill="none" stroke="#8d613d" stroke-width="2" stroke-dasharray="2 2"/>
  <path d="M17 35h10M31 28h9M34 45h10" stroke="#9f7148" stroke-width="1"/>
  <circle cx="42" cy="30" r="7" fill="#694630"/>
  <path d="M42 24l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#f1d49a"/>
  <path d="M49 15h3v35h-3zM10 15h3v35h-3z" fill="#a26c43"/>
</svg>`;

import { editingApproach } from '../features/progress/domain/ActivityProgress.js';
import { CaretLight } from './CaretLight.js';
import { RewardEffects } from './RewardEffects.js';
import { SceneFeedback } from './SceneFeedback.js';
import { SilkWaves } from './flow/SilkWaves.js';
import { PetChat } from './PetChat.js';
import { SceneSky } from './sky.js';
import { avatarSignature, buildAvatar } from './avatar.js';
import { CoinSkinSettings } from './coin-skins/CoinSkinSettings.js';
import { MapPanel } from './MapPanel.js';
import { StoryRoom } from '../features/story/presentation/StoryRoom.js';

/**
 * Card shell: settings, lifecycle, the account snapshot and sound. The
 * editing light lives in CaretLight, reward feedback in RewardEffects and
 * the sprite stack in avatar.ts. The delegating methods below are the stable
 * surface that previews and verification tools address (and may override).
 */
export class GamifyView {
  host: HTMLDivElement;
  root: ShadowRoot;
  card: HTMLElement;
  adventure: AdventureView;
  caret: CaretLight;
  effects: RewardEffects;
  flow: SilkWaves;
  private readonly coinSkinSettings: CoinSkinSettings;
  private readonly mapPanel: MapPanel;
  private readonly onOpenNote?: (pageId: string) => boolean | void;
  private readonly onDiagnostic?: (event: ViewDiagnosticEvent) => void;
  scene: SceneFeedback;
  chat: PetChat;
  sky: SceneSky;
  effectTimers: Set<number>;
  outside: (event: PointerEvent) => void;
  escape: (event: KeyboardEvent) => void;
  soundEnabled = true;
  isSettings = false;
  testMode = false;
  destroyed = false;
  audio?: AudioContext;
  lastSound = 0;
  opener?: HTMLElement;
  private readonly storyRoom?: StoryRoom;
  avatarKey: string | null = null;
  constructor({
    css,
    onConnect,
    onSound,
    onExportDiagnostics,
    onDiagnostic,
    onAdventureLoad,
    onAdventureAction,
    onGuildCommand,
    onOpenNote,
    mapCache,
    worldSeed,
    worldLayout,
    story,
    coinSkinPreferences,
  }: ViewOptions) {
    this.onOpenNote = onOpenNote;
    this.onDiagnostic = onDiagnostic;
    this.host = document.createElement('div');
    this.host.id = 'gamify-for-siyuan-view';
    this.root = this.host.attachShadow({ mode: 'open' });
    this.root.innerHTML = `<style>${css}</style>
      <section class="card" aria-label="Gamify for SiYuan" hidden>
        <header><div class="brand">${STAR_ICON}<span>GAMIFY <b>for SiYuan</b></span></div><div class="tools"><button type="button" class="icon coin-skin-toggle" aria-label="金币外观" title="金币外观" aria-expanded="false" aria-controls="coin-skin-settings">◈</button><button class="icon settings-toggle" aria-label="连接设置" title="连接设置">⚙</button><button class="icon close" aria-label="收起卡片">×</button></div></header>
        <div class="dashboard">
          <div class="scene"><div class="sky-day" aria-hidden="true"></div><div class="sky-dusk" aria-hidden="true"></div><div class="orbit"></div><div class="star-field" aria-hidden="true"><i class="star s1">✦</i><i class="star s2">✧</i><i class="star s3">·</i><i class="star s4">✦</i></div><div class="moon-halo"></div><div class="moon" aria-hidden="true"><svg viewBox="-12 -12 24 24"><circle class="moon-base" r="10"></circle><path class="moon-lit"></path><circle class="moon-edge" r="10"></circle></svg></div><div class="sun" aria-hidden="true"></div><div class="hill back"></div><div class="hill front"></div><div class="pedestal"></div><i class="mote-ambient m1"></i><i class="mote-ambient m2"></i><i class="mote-ambient m3"></i><i class="mote-ambient m4"></i><div class="ground-glow"></div><div class="avatar" role="img" aria-label="Habitica 角色"><span class="placeholder">✧</span></div><div class="pet-bubble" role="note" hidden><span class="pet-bubble-text"></span></div><button type="button" class="scene-entry map-entry map-toggle" aria-label="展开旅人地图册" title="旅人地图册" aria-expanded="false" aria-controls="map-panel"><span class="scene-window">${MAP_ART}<span class="scene-stars">✧</span></span><span class="scene-plaque">旅人地图册 ›</span></button></div>
          <div class="identity"><span class="eyebrow player-caption">YOUR ADVENTURE</span><h2 class="player-name">冒险，从这里开始</h2><div class="player-meta">连接你的 Habitica 角色</div></div>
          <div class="vitals" hidden><div class="flow-vitals"><div class="bar-label"><span>活跃强度</span><span class="flow-state"></span></div><div class="flow-band" role="img" aria-label="活跃强度：静水"><canvas class="flow-canvas" aria-hidden="true"></canvas></div></div><div class="coins"><span>◈ <b class="gold">0</b> <span class="gold-label">金币</span></span><span class="level"></span></div></div>
          <div class="notice" role="status"></div>
        </div>
        <form class="settings" hidden autocomplete="off"><span class="eyebrow">连接你的冒险</span><h2>与 Habitica 同行</h2><p>完成笔记里的小事，也让角色向前一步。</p><label>User ID<input name="userId" required spellcheck="false" autocomplete="off" placeholder="Habitica 用户 ID"></label><label>API Token<input name="token" type="password" required autocomplete="off" placeholder="Habitica API Token"></label><a href="https://habitica.com/user/settings/api" target="_blank" rel="noopener noreferrer">在 Habitica 中查看连接信息 ↗</a><label class="sound"><input name="sound" type="checkbox" checked> 完成音效<span>轻巧、短促的回应</span></label><button class="primary" type="submit">连接并保存</button><p class="privacy">凭据仅保存在当前设备；不上传笔记内容。连接时会创建一个最低难度的专用正向习惯。</p><div class="form-status" role="status"></div></form>
        <section class="coin-skin-settings" id="coin-skin-settings" aria-labelledby="coin-skin-heading" hidden></section>
        <section class="map-panel" id="map-panel" aria-labelledby="map-heading" hidden><div class="map-head"><h3 id="map-heading">旅人地图册</h3><div class="map-head-actions"><button type="button" class="secondary" data-export-image aria-label="导出大图 SVG">导出图片</button><button type="button" class="secondary" data-fullscreen aria-label="全屏查看地图">全屏</button><button type="button" class="secondary" data-close>返回</button></div></div><div class="map-stage" role="img" tabindex="0" aria-label="由思源笔记生成的奇幻地图"><div class="map-viewport"></div><div class="map-zoom" role="group" aria-label="地图缩放"><button type="button" data-zoom-out aria-label="缩小地图">−</button><button type="button" data-zoom-in aria-label="放大地图">＋</button></div></div><details class="map-legend" hidden><summary>图例</summary><div class="map-legend-content"></div></details><div class="map-tooltip" role="tooltip" hidden></div><div class="map-filters" hidden></div><details class="map-chronicle" hidden><summary><span class="map-chronicle-kicker">世界志</span><span class="map-chronicle-summary"></span></summary><div class="map-chronicle-body"></div></details><p class="map-status" role="status"></p></section>
      </section><div class="toast" role="status" hidden>${STAR_ICON}<span></span></div><div class="particles" aria-hidden="true"></div><div class="line-effects" aria-hidden="true"></div><div class="announcer" role="status"></div>`;
    this.caret = new CaretLight(this);
    this.effects = new RewardEffects(this);
    this.effectTimers = new Set();
    this.chat = new PetChat(this);
    this.sky = new SceneSky(this);
    required(this.root, '.settings > p').textContent = '连接你的 Habitica 角色。';
    if (onExportDiagnostics) {
      const exportButton = document.createElement('button');
      exportButton.type = 'button';
      exportButton.textContent = '导出诊断日志';
      exportButton.onclick = onExportDiagnostics;
      required(this.root, '.form-status').before(exportButton);
    }
    document.body.append(this.host);
    this.card = required(this.root, '.card');
    this.flow = new SilkWaves(
      this.host,
      required(this.root, '.flow-band'),
      required(this.root, '.flow-state'),
    );
    this.scene = new SceneFeedback(this);
    required(this.root, '.close').onclick = () => this.close();
    required(this.root, '.settings-toggle').onclick = () => this.settings(!this.isSettings);
    const form = required(this.root, 'form');
    const sharing = document.createElement('div');
    sharing.className = 'connection-sharing';
    sharing.innerHTML =
      '<label class="sound"><input name="syncCredentials" type="checkbox"> 随思源同步连接信息</label><p class="privacy">默认关闭。开启后，User ID 和 API Token 将明文保存在工作空间插件文件中，随思源数据同步；手机同步后可直接连接。</p>';
    required(form, '.primary').before(sharing);
    this.coinSkinSettings = new CoinSkinSettings(
      this.root,
      coinSkinPreferences,
      (skin) => {
        this.effects.coinSkin = skin;
      },
      (open) => {
        if (open) {
          this.isSettings = false;
          this.mapPanel.close();
        }
        this.renderCardSection(open);
      },
    );
    this.mapPanel = new MapPanel(
      this.root,
      this,
      (open) => {
        if (open) {
          this.isSettings = false;
          this.coinSkinSettings.close();
        }
        this.renderCardSection(this.coinSkinSettings.isOpen, open);
      },
      mapCache,
      worldSeed,
      worldLayout,
      story,
    );
    if (story)
      this.storyRoom = new StoryRoom(this.root, story, {
        onReport: () => this.mapPanel.refreshStory(),
        openNote: (pageId) => {
          if (!this.openNote(pageId)) return false;
          this.mapPanel.close();
          return true;
        },
      });
    required(form, ':scope > .privacy').textContent =
      '凭据仅用于 Habitica，不上传笔记内容。未开启同步时仅保存在当前设备。';
    form.onsubmit = async (event) => {
      event.preventDefault();
      const button = required(form, '.primary');
      button.disabled = true;
      this.formStatus('正在连接……');
      try {
        await onConnect({
          userId: input(form, 'userId').value.trim(),
          token: input(form, 'token').value.trim(),
          sound: input(form, 'sound').checked,
          syncCredentials: input(form, 'syncCredentials').checked,
        });
        this.formStatus('连接成功');
        this.settings(false);
      } catch (e) {
        this.formStatus(errorMessage(e));
      } finally {
        button.disabled = false;
      }
    };
    input(form, 'sound').onchange = () => onSound(input(form, 'sound').checked);
    this.adventure = new AdventureView(this, {
      onLoad: onAdventureLoad,
      onGuildCommand,
      onAction: onAdventureAction,
    });
    this.outside = (event) => {
      if (
        !event.composedPath().includes(this.host) &&
        !(event.target instanceof Element ? event.target : null)?.closest(
          '[data-type="gamify-for-siyuancompanion"]',
        )
      )
        this.close();
    };
    this.escape = (event) => {
      if (event.key === 'Escape' && !this.card.hidden) {
        if (this.mapPanel.exitImmersive()) return;
        if (this.mapPanel.close(true)) return;
        if (this.coinSkinSettings.close(true)) return;
        this.close();
        this.opener?.focus();
      }
    };
    document.addEventListener('pointerdown', this.outside);
    document.addEventListener('keydown', this.escape);
  }
  formStatus(message: string) {
    required(this.root, '.form-status').textContent = message;
  }
  restoreCoinSkin() {
    return this.coinSkinSettings.restore();
  }
  credentials(value: Credentials) {
    const form = required(this.root, 'form');
    input(form, 'userId').value = value.userId || '';
    input(form, 'token').value = value.token || '';
    input(form, 'sound').checked = value.sound !== false;
    this.soundEnabled = value.sound !== false;
    input(form, 'syncCredentials').checked = value.syncCredentials === true;
  }
  settings(show: boolean) {
    if (show) this.mapPanel.close();
    if (show) this.coinSkinSettings.close();
    this.isSettings = show;
    this.renderCardSection(this.coinSkinSettings.isOpen);
    // .mobile is the platform projection (see plugin/platform.ts); skip
    // autofocus on mobile so the keyboard does not pop uninvited.
    if (show && !this.host.classList.contains('mobile')) required(this.root, 'input').focus();
  }

  openNote(pageId: string): boolean {
    if (!this.onOpenNote) return false;
    return this.onOpenNote(pageId) !== false;
  }
  private renderCardSection(appearanceOpen: boolean, mapOpen = this.mapPanel?.isOpen ?? false) {
    required(this.root, '.settings').hidden = !this.isSettings;
    required(this.root, '.dashboard').hidden = this.isSettings || appearanceOpen || mapOpen;
    required(this.root, '.map-panel').hidden = !mapOpen;
  }
  open(opener?: HTMLElement) {
    this.opener = opener;
    this.card.hidden = false;
    this.chat.setOpen(true);
    this.sky.refresh();
    this.flow.setOpen(true);
    if (!this.host.classList.contains('mobile')) required(this.root, '.close').focus();
    this.unlockSound();
  }
  close() {
    if (this.adventure?.performing) return;
    this.adventure?.dismiss(true);
    this.mapPanel.close();
    this.coinSkinSettings.close();
    this.card.hidden = true;
    this.flow.setOpen(false);
    this.chat.setOpen(false);
  }
  update({ state, user, message = '', testMode = false, activity, adventure = {} }: ViewSnapshot) {
    this.caret.approach = editingApproach(state);
    this.scene.approach(this.caret.approach);
    this.testMode = testMode;
    if (testMode)
      user = {
        profile: { name: '练习中的冒险者' },
        stats: { lvl: 1, hp: 50, maxHealth: 50, gp: state.total, class: 'warrior' },
      };
    this.caret.setClass(user?.stats?.class);
    const text = (selector: string, value: unknown) => {
      required(this.root, selector).textContent = String(value);
    };
    text('.notice', message);
    required(this.root, '.vitals').hidden = !user;
    this.flow.setEnabled(!!user);
    this.flow.update(state, activity);
    if (!user) {
      text('.player-name', '冒险，从这里开始');
      text('.player-meta', '连接你的 Habitica 角色');
      this.avatarKey = null;
      required(this.root, '.avatar').innerHTML = '<span class="placeholder">✧</span>';
      this.chat.setPet(false, false);
    }
    if (user) {
      text('.player-name', user.profile?.name || '冒险者');
      text(
        '.player-meta',
        `Lv. ${user.stats?.lvl} · ${({ warrior: '战士', wizard: '法师', healer: '医者', rogue: '盗贼' } as Record<string, string>)[user.stats?.class || ''] || '冒险者'}`,
      );
      text('.gold', Number(user.stats?.gp || 0).toFixed(2));
      text('.gold-label', testMode ? '模拟金币' : '金币');
      text('.level', `${testMode ? '已模拟' : '已领取'} ${state.total} 次 Habitica 奖励`);
      const key = avatarSignature(user);
      if (key !== this.avatarKey) {
        this.avatarKey = key;
        buildAvatar(required(this.root, '.avatar'), user);
      }
      const pet = user.items?.currentPet || '';
      this.chat.setPet(/^[\w-]+$/.test(pet), !!user.preferences?.sleep);
    }
    this.adventure.update({ user, testMode, ...adventure });
  }
  async unlockSound() {
    try {
      const Audio =
        globalThis.AudioContext ||
        (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Audio) {
        this.audio ||= new Audio();
        if (this.audio.state === 'suspended') await this.audio.resume();
      }
    } catch {
      /* Audio is optional. */
    }
  }
  chime(celebrate: boolean) {
    if (
      !this.soundEnabled ||
      !this.audio ||
      this.audio.state !== 'running' ||
      Date.now() - (this.lastSound || 0) < 350
    )
      return;
    this.lastSound = Date.now();
    (celebrate ? [659.25, 830.61, 987.77, 1318.51] : [880, 1318.51]).forEach((frequency, i) => {
      const start = this.audio!.currentTime + i * 0.065,
        oscillator = this.audio!.createOscillator(),
        gain = this.audio!.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      oscillator.connect(gain);
      gain.connect(this.audio!.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.35);
    });
    if (celebrate)
      [1568, 2093, 2637].forEach((frequency, i) => {
        const start = this.audio!.currentTime + 0.42 + i * 0.09;
        const tone = this.audio!.createOscillator(),
          gain = this.audio!.createGain();
        tone.type = 'triangle';
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
        tone.connect(gain);
        gain.connect(this.audio!.destination);
        tone.start(start);
        tone.stop(start + 0.18);
      });
  }
  later(callback: () => void, delay: number) {
    const timer = window.setTimeout(() => {
      this.effectTimers.delete(timer);
      callback();
    }, delay);
    this.effectTimers.add(timer);
    return timer;
  }
  // Stable delegating surface. Previews may override these methods; internal
  // subsystems call them through the host so overrides keep taking effect.
  get caretFollower(): CaretFollower | null {
    return this.caret.follower;
  }
  get nativeCaretStyle(): HTMLStyleElement | undefined {
    return this.caret.nativeCaretStyle;
  }
  visibleTodo(context: FeedbackContext = {}) {
    return this.effects.visibleTodo(context);
  }
  completeTodo(context: FeedbackContext = {}) {
    this.effects.completeTodo(context);
  }

  reportDiagnostic(event: ViewDiagnosticEvent): void {
    this.onDiagnostic?.(event);
  }
  cancelTodo(blockId: string) {
    this.effects.cancelTodo(blockId);
  }
  maintainBlock(context: FeedbackContext = {}) {
    this.caret.maintainBlock(context);
    this.scene.activity();
  }
  editingFeedback(context: FeedbackContext & { progress?: number } = {}) {
    this.caret.editingFeedback(context);
    this.scene.activity();
    this.scene.approach(this.caret.approach);
  }
  caretPoint(context: FeedbackContext = {}): Point | null {
    return this.caret.point(context);
  }
  caretFeedback(point: Point, gold = false, weight = 0, purpleAfterglow = false) {
    this.caret.feedback(point, gold, weight, purpleAfterglow);
  }
  followEditingPoint(point: Point, gold: boolean): CaretFollower {
    return this.caret.follow(point, gold);
  }
  stopCaretFollower() {
    this.caret.stop();
  }
  rewardFeedback(gold: number | null | undefined, context: FeedbackContext = {}) {
    this.effects.rewardFeedback(gold, context);
    this.scene.cheer();
  }
  meteor() {
    this.scene.meteor();
  }
  moonBloom() {
    this.scene.moonBloom();
  }
  sparkles(point: Point, count = 9, gold = false) {
    this.effects.sparkles(point, count, gold);
  }
  feedback(message: string, celebrate = false, point?: Point, emitStars = true) {
    this.effects.feedback(message, celebrate, point, emitStars);
  }
  destroy() {
    this.storyRoom?.destroy();
    this.mapPanel.destroy();
    this.coinSkinSettings.close();
    this.adventure?.destroy();
    this.destroyed = true;
    this.scene.destroy();
    this.chat.destroy();
    this.sky.destroy();
    this.caret.stop();
    this.caret.nativeCaretStyle?.remove();
    this.effects.destroy();
    this.flow.destroy();
    for (const timer of this.effectTimers) clearTimeout(timer);
    this.audio?.close();
    document.removeEventListener('pointerdown', this.outside);
    document.removeEventListener('keydown', this.escape);
    this.host.remove();
  }
}

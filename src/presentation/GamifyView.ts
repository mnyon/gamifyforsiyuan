/**
 * Main plugin shell and Shadow DOM view.
 *
 * Builds the character card, settings, scene entries and feature slots, then
 * exposes narrow update methods consumed by the plugin composition root.
 */
import { required } from './elements.js';
import { ConnectionSettings } from './ConnectionSettings.js';
import type { Credentials } from '../features/connection/domain/credentials.js';
import type { ProgressState } from '../features/progress/domain/types.js';
import type {
  ProgressRecovery,
  ProgressRecoveryChoice,
} from '../features/progress/application/ProgressRecovery.js';
import { ProgressRecoveryPanel } from './ProgressRecoveryPanel.js';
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
  private readonly connectionSettings: ConnectionSettings;
  private readonly mapPanel: MapPanel;
  private readonly progressRecovery: ProgressRecoveryPanel;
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
    resolveCafe,
    readingDirector,
    coinSkinPreferences,
  }: ViewOptions) {
    this.onOpenNote = onOpenNote;
    this.onDiagnostic = onDiagnostic;
    this.host = document.createElement('div');
    this.host.id = 'gamify-for-siyuan-view';
    this.root = this.host.attachShadow({ mode: 'open' });
    this.root.innerHTML = `<style>${css}</style>
      <section class="card" aria-label="Gamify for SiYuan" hidden>
        <header><div class="brand">${STAR_ICON}<span>GAMIFY <b>for SiYuan</b></span></div><div class="tools"><button type="button" class="icon coin-skin-toggle" aria-label="金币外观" title="金币外观" aria-expanded="false" aria-controls="coin-skin-settings">◈</button><button type="button" class="icon settings-toggle" aria-label="连接设置" title="连接设置" aria-expanded="false" aria-controls="connection-settings">⚙</button><button class="icon close" aria-label="收起卡片">×</button></div></header>
        <div class="dashboard">
          <div class="scene"><div class="sky-day" aria-hidden="true"></div><div class="sky-dusk" aria-hidden="true"></div><div class="orbit"></div><div class="star-field" aria-hidden="true"><i class="star s1">✦</i><i class="star s2">✧</i><i class="star s3">·</i><i class="star s4">✦</i></div><div class="moon-halo"></div><div class="moon" aria-hidden="true"><svg viewBox="-12 -12 24 24"><circle class="moon-base" r="10"></circle><path class="moon-lit"></path><circle class="moon-edge" r="10"></circle></svg></div><div class="sun" aria-hidden="true"></div><div class="hill back"></div><div class="hill front"></div><div class="pedestal"></div><i class="mote-ambient m1"></i><i class="mote-ambient m2"></i><i class="mote-ambient m3"></i><i class="mote-ambient m4"></i><div class="ground-glow"></div><div class="avatar" role="img" aria-label="Habitica 角色"><span class="placeholder">✧</span></div><div class="pet-bubble" role="note" hidden><span class="pet-bubble-text"></span></div><button type="button" class="scene-entry map-entry map-toggle" aria-label="展开旅人地图册" title="旅人地图册" aria-expanded="false" aria-controls="map-panel"><span class="scene-window">${MAP_ART}<span class="scene-stars">✧</span></span><span class="scene-plaque">旅人地图册 ›</span></button></div>
          <div class="identity">
            <span class="eyebrow player-caption">YOUR ADVENTURE</span><h2 class="player-name">冒险，从这里开始</h2><div class="player-meta" hidden></div>
            <div class="dashboard-actions">
              <button type="button" class="primary cafe-entry" aria-haspopup="dialog" hidden><span class="cafe-lamp-icon" aria-hidden="true"></span>去咖啡屋</button>
              <button type="button" class="habitica-entry" aria-controls="connection-settings">Habitica 角色 ›</button>
            </div>
          </div>
          <div class="vitals" hidden><div class="flow-vitals"><div class="bar-label"><span>活跃强度</span><span class="flow-state"></span></div><div class="flow-band" role="img" aria-label="活跃强度：静水"><canvas class="flow-canvas" aria-hidden="true"></canvas></div></div><div class="coins"><span>◈ <b class="gold">0</b> <span class="gold-label">金币</span></span><span class="level"></span></div></div>
          <div class="notice" role="status"></div>
        </div>
        <form class="settings" id="connection-settings" hidden autocomplete="off"></form>
        <section class="coin-skin-settings" id="coin-skin-settings" aria-labelledby="coin-skin-heading" hidden></section>
        <section class="map-panel" id="map-panel" aria-labelledby="map-heading" hidden><div class="map-head"><h3 id="map-heading">旅人地图册</h3><div class="map-head-actions"><button type="button" class="secondary" data-open-atlas aria-haspopup="dialog" disabled>翻阅地图册</button><button type="button" class="secondary" data-compare-world aria-haspopup="dialog">版本对照</button><button type="button" class="secondary" data-export-image aria-label="导出大图 SVG">导出图片</button><button type="button" class="secondary" data-fullscreen aria-label="全屏查看地图">全屏</button><button type="button" class="secondary" data-close>返回</button></div></div>
          <div class="map-exploration-controls">
            <nav class="map-region-navigation" aria-label="地图范围" hidden><button type="button" class="secondary" hidden>大陆总览</button><select aria-label="探索区域"></select></nav>
            <button type="button" class="secondary" data-reading-route aria-expanded="false" aria-controls="map-reading-route-start map-reading-route-result" hidden>阅读路线</button>
          </div>
          <select class="map-reading-route-start" id="map-reading-route-start" aria-label="路线起点" hidden></select>
          <div class="map-stage" role="group" tabindex="0" aria-label="由思源笔记生成的奇幻地图"><div class="map-viewport"></div><div class="map-zoom" role="group" aria-label="地图缩放"><button type="button" data-zoom-out aria-label="缩小地图">−</button><button type="button" data-zoom-in aria-label="放大地图">＋</button></div></div>
          <section class="map-reading-route-result" id="map-reading-route-result" aria-label="阅读路线" hidden>
            <p class="map-reading-route-status" role="status"></p><ol aria-label="沿途站点"></ol>
          </section>
          <details class="map-regional-notes" hidden><summary>区域笔记</summary><ul></ul></details>
          <details class="map-legend" hidden><summary>图例</summary><div class="map-legend-content"></div></details><div class="map-tooltip" role="tooltip" hidden></div><div class="map-filters" hidden></div><details class="map-chronicle" hidden><summary><span class="map-chronicle-kicker">世界志</span><span class="map-chronicle-summary"></span></summary><div class="map-chronicle-body"></div></details><p class="map-status" role="status"></p></section>
      </section><div class="toast" role="status" hidden>${STAR_ICON}<span></span></div><div class="particles" aria-hidden="true"></div><div class="line-effects" aria-hidden="true"></div><div class="announcer" role="status"></div>`;
    this.caret = new CaretLight(this);
    this.effects = new RewardEffects(this);
    this.effectTimers = new Set();
    this.chat = new PetChat(this);
    this.sky = new SceneSky(this);
    document.body.append(this.host);
    this.card = required(this.root, '.card');
    this.progressRecovery = new ProgressRecoveryPanel(this.root);
    this.flow = new SilkWaves(
      this.host,
      required(this.root, '.flow-band'),
      required(this.root, '.flow-state'),
    );
    this.scene = new SceneFeedback(this);
    required(this.root, '.close').onclick = () => this.close();
    required(this.root, '.settings-toggle').onclick = () => this.settings(!this.isSettings);
    required(this.root, '.habitica-entry').onclick = () => this.settings(true);
    this.connectionSettings = new ConnectionSettings(required(this.root, 'form'), {
      onConnect,
      onSound,
      onExportDiagnostics,
    });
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
      readingDirector,
    );
    if (story) {
      this.storyRoom = new StoryRoom(this.root, story, {
        onReport: () => this.mapPanel.refreshStory(),
        resolveCafe,
        talk: (guest) => story.talkReading(guest),
        openNote: (pageId) => {
          if (!this.openNote(pageId)) return false;
          this.mapPanel.close();
          return true;
        },
      });
      const cafe = required(this.root, '.cafe-entry');
      cafe.hidden = false;
      cafe.onclick = () => void this.storyRoom?.open();
    }
    this.adventure = new AdventureView(this, {
      onLoad: onAdventureLoad,
      onGuildCommand,
      onAction: onAdventureAction,
    });
    this.outside = (event) => {
      if (this.progressRecovery.isOpen) return;
      if (
        !event.composedPath().includes(this.host) &&
        !(event.target instanceof Element ? event.target : null)?.closest(
          '[data-type="gamify-for-siyuancompanion"]',
        )
      )
        this.close();
    };
    this.escape = (event) => {
      if (this.progressRecovery.isOpen) return;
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
  restoreCoinSkin() {
    return this.coinSkinSettings.restore();
  }
  credentials(value: Credentials) {
    this.connectionSettings.fill(value);
    this.soundEnabled = value.sound !== false;
  }
  settings(show: boolean) {
    if (show) this.mapPanel.close();
    if (show) this.coinSkinSettings.close();
    this.isSettings = show;
    this.renderCardSection(this.coinSkinSettings.isOpen);
    // .mobile is the platform projection (see plugin/platform.ts); skip
    // autofocus on mobile so the keyboard does not pop uninvited.
    if (show && !this.host.classList.contains('mobile')) this.connectionSettings.focusGuide();
  }

  requestProgressRecovery(recovery: ProgressRecovery): Promise<ProgressRecoveryChoice | null> {
    return this.progressRecovery.request(recovery);
  }
  progressRecoveryFailed(error: unknown) {
    this.progressRecovery.fail(error);
  }
  closeProgressRecovery() {
    this.progressRecovery.close();
  }
  cancelProgressRecovery() {
    this.progressRecovery.cancel();
  }

  openNote(pageId: string): boolean {
    if (!this.onOpenNote) return false;
    return this.onOpenNote(pageId) !== false;
  }
  private renderCardSection(appearanceOpen: boolean, mapOpen = this.mapPanel?.isOpen ?? false) {
    this.connectionSettings.setVisible(this.isSettings);
    required(this.root, '.settings-toggle').setAttribute('aria-expanded', String(this.isSettings));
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
    if (this.progressRecovery.isOpen || this.adventure?.performing) return;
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
    const actions = required(this.root, '.dashboard-actions');
    actions.classList.toggle('is-connected', !!user);
    actions.hidden = !!user && !this.storyRoom;
    required(this.root, '.habitica-entry').hidden = !!user;
    required(this.root, '.player-meta').hidden = !user;
    required(this.root, '.avatar').setAttribute('aria-hidden', String(!user));
    required(this.root, '.vitals').hidden = !user;
    this.flow.setEnabled(!!user);
    this.flow.update(state, activity);
    if (!user) {
      text('.player-name', '冒险，从这里开始');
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
  guildComplete(panel: HTMLElement) {
    this.effects.guildComplete(panel);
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
    this.progressRecovery.destroy();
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

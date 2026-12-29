import { LocalOutfits } from '../features/companion/adapters/LocalOutfits.js';
import { applyOutfit } from '../features/companion/application/applyOutfit.js';
import type { OutfitPlan } from '../features/companion/domain/Outfit.js';
import type { HabiticaClient } from '../adapters/habitica/HabiticaClient.js';
import { actionResult } from '../adapters/habitica/schema.js';
import { HabiticaCompanionGateway } from '../features/companion/adapters/HabiticaCompanionGateway.js';
import { LocalActionJournal } from '../features/companion/adapters/LocalActionJournal.js';
import { acknowledgeAction } from '../features/companion/application/acknowledgeAction.js';
import { executeAction } from '../features/companion/application/executeAction.js';
import type { ExecuteActionPorts, WardrobePort } from '../features/companion/application/ports.js';
import { companionAction } from '../features/companion/domain/types.js';
import type {
  ActionStatus,
  ArmoireResult,
  CompanionContent,
  CompanionUser,
} from '../features/companion/domain/types.js';
import type { AdventureSnapshot } from '../features/companion/presentation/AdventureView.js';
import type { Credentials } from '../features/connection/domain/credentials.js';
import type { DiagnosticOperation } from './Diagnostics.js';

export interface AdventureHost {
  disposed: boolean;
  testMode: boolean;
  active: boolean;
  client: HabiticaClient | null;
  user: CompanionUser | null;
  content: CompanionContent | null;
  shops: AdventureSnapshot['shops'];
  adventureBusy: boolean;
  adventureUncertain: ActionStatus;
  sending: boolean;
  resolving: boolean;
  connecting: boolean;
  refreshing: boolean;
  credentials: Credentials;
  storeKey: string;
  message: string;
  loadAdventure(page: 'home' | 'shop' | 'bag'): Promise<void>;
  render(): void;
  report(error: unknown, operation?: DiagnosticOperation): void;
}

/** Character, shop, skill, bag and armoire workflows. */
export class AdventureFlow {
  constructor(private readonly host: AdventureHost) {}

  async loadAdventure(page: 'home' | 'shop' | 'bag' = 'home'): Promise<void> {
    if (this.host.testMode || this.host.disposed || !this.host.client) return;
    const client = this.host.client;
    const locale = this.host.user?.preferences?.language || 'zh';
    // Content and the user snapshot arrive independently: the catalog is often
    // already on disk, so paint skills before /user has answered.
    let failure: unknown;
    const keep = (error: unknown) => {
      failure ??= error;
    };
    const content = client.content(locale).then((value) => {
      if (this.host.disposed || client !== this.host.client) return;
      this.host.content = value;
      this.host.render();
    }, keep);
    const user = client.user().then((value) => {
      if (this.host.disposed || client !== this.host.client) return;
      this.host.user = value;
      this.host.render();
    }, keep);
    await Promise.all([content, user]);
    if (this.host.disposed || client !== this.host.client) return;
    if (page === 'shop')
      try {
        if (await this.fetchShops(client)) this.host.render();
      } catch (error) {
        keep(error);
      }
    if (failure) throw failure;
  }

  /**
   * Reload the three shop snapshots for one client. Resolves false when the
   * caller was superseded; it never mutates or renders on its own.
   */
  async fetchShops(client: HabiticaClient): Promise<boolean> {
    const [market, gear, seasonal] = await Promise.all([
      client.shop('market'),
      client.shop('market-gear'),
      client.shop('seasonal'),
    ]);
    if (this.host.disposed || client !== this.host.client) return false;
    this.host.shops = { market, gear, seasonal };
    return true;
  }

  /**
   * A successful purchase always invalidates the shop cache, which empties the
   * shelf until the next visit. Re-read it right away so the shop keeps showing
   * goods (and the new prices/locks) instead of going blank.
   */
  async refreshShopSnapshot(client: HabiticaClient): Promise<void> {
    try {
      if (!(await this.fetchShops(client))) return;
    } catch {
      // The purchase already succeeded. The shelf keeps its retry affordance
      // rather than turning a settled purchase into an error message.
      return;
    }
    if (!this.host.disposed && client === this.host.client) this.host.render();
  }

  /** Prefetch the catalog after connecting so the skill list is ready when opened. */
  warmAdventure(): void {
    if (this.host.testMode || this.host.disposed || !this.host.client || this.host.content) return;
    const client = this.host.client;
    const locale = this.host.user?.preferences?.language || 'zh';
    client.content(locale).then(
      (content) => {
        if (this.host.disposed || client !== this.host.client || this.host.content) return;
        this.host.content = content;
        this.host.render();
      },
      () => {
        /* Panels retry on their own; a failed warm-up is not user-visible. */
      },
    );
  }

  companionPorts(client: HabiticaClient): ExecuteActionPorts {
    const account = this.host.credentials.userId;
    if (!account) throw new Error('Habitica 账号尚未连接');
    const isCurrent = () =>
      !this.host.disposed &&
      client === this.host.client &&
      account === this.host.credentials.userId;
    return {
      gateway: new HabiticaCompanionGateway(client, async (kind) => {
        await this.host.loadAdventure(kind === 'buy' ? 'shop' : 'home');
        return { content: this.host.content, shops: this.host.shops };
      }),
      journal: new LocalActionJournal(this.host.storeKey, account),
      isCurrent,
      now: () => Date.now(),
      onUser: (user) => {
        if (isCurrent()) this.host.user = user;
      },
      onStatus: (status) => {
        if (isCurrent()) this.host.adventureUncertain = status;
      },
      onShopsInvalidated: () => {
        if (isCurrent()) this.host.shops = null;
      },
    };
  }

  wardrobe(): WardrobePort {
    const scope = () =>
      this.host.credentials.userId ? this.host.storeKey + ':' + this.host.credentials.userId : '';
    const store = () => new LocalOutfits(scope());
    return {
      scope,
      list: () => store().list(),
      save: (p) => store().save(p),
      remove: (p) => store().remove(p),
      apply: (plan, progress) => this.wear(plan, progress),
    };
  }
  private checkReady() {
    if (this.host.testMode) throw new Error('测试构建不执行真实购买、施放或装备');
    if (this.host.disposed || !this.host.active || !this.host.client)
      throw new Error('请在已连接的主窗口操作');
    if (
      this.host.adventureBusy ||
      this.host.sending ||
      this.host.resolving ||
      this.host.connecting ||
      this.host.refreshing
    )
      throw new Error('正在同步奖励或处理请求，请稍后再试');
    if (this.host.adventureUncertain) throw new Error('上次操作结果尚未确认，请先在 Habitica 核对');
  }
  async wear(plan: OutfitPlan, progress: (done: number, total: number) => void) {
    this.checkReady();
    const { client, content } = this.host;
    if (!client || !content) throw new Error('请重新打开背包。');
    const ports = this.companionPorts(client);
    this.host.adventureBusy = true;
    try {
      this.host.render();
      await applyOutfit(
        plan,
        content,
        { ...ports, isCurrent: () => this.host.active && ports.isCurrent() },
        progress,
      );
    } finally {
      this.host.adventureBusy = false;
      this.host.render();
    }
  }

  async adventureAction(
    kind: 'buy' | 'cast' | 'equip',
    key: string,
  ): Promise<ArmoireResult | void> {
    this.checkReady();
    if (!this.host.client) throw new Error('未连接');
    const action = companionAction(kind, key);
    const client = this.host.client;
    const ports = this.companionPorts(client);
    this.host.adventureBusy = true;
    this.host.render();
    try {
      const outcome = await executeAction(action, ports);
      if (ports.isCurrent()) this.host.message = outcome.message;
      // Refill the emptied shelf before the busy flag clears, so the shop never
      // repaints itself as an empty page on the way back.
      if (kind === 'buy' && ports.isCurrent()) await this.refreshShopSnapshot(client);
      return outcome.result === undefined ? undefined : actionResult(outcome.result);
    } finally {
      this.host.adventureBusy = false;
      this.host.render();
    }
  }

  async reconcileAdventure(): Promise<void> {
    if (
      !this.host.adventureUncertain ||
      this.host.adventureBusy ||
      this.host.testMode ||
      this.host.disposed ||
      !this.host.active ||
      !this.host.client ||
      this.host.sending ||
      this.host.resolving ||
      this.host.connecting ||
      this.host.refreshing
    )
      return;
    const confirmed = globalThis.confirm(
      '请先到 Habitica 核对上次购买、技能或装备是否已生效。解除暂停不会重新发送该操作。确认已核对并解除暂停？',
    );
    if (!confirmed) return;
    const ports = this.companionPorts(this.host.client);
    this.host.adventureBusy = true;
    try {
      if (await acknowledgeAction(confirmed, ports))
        this.host.message = '已解除操作暂停；不会重发上次操作';
    } catch (error) {
      this.host.report(error, 'adventure.reconcile');
    } finally {
      this.host.adventureBusy = false;
      this.host.render();
    }
  }
}

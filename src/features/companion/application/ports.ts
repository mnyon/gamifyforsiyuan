import type { OutfitPlan, Preset } from '../domain/Outfit.js';
import type {
  ActionStatus,
  CompanionAction,
  CompanionSkill,
  CompanionUser,
  EquippableGear,
  PurchasableItem,
} from '../domain/types.js';
export interface ActionCatalog {
  skillFor(user: CompanionUser, key: string): CompanionSkill | undefined;
  productFor(user: CompanionUser, key: string): PurchasableItem | undefined;
  gearFor(user: CompanionUser, key: string): EquippableGear | undefined;
}
export interface CompanionGateway {
  loadCatalog(kind: CompanionAction['kind']): Promise<ActionCatalog>;
  readPlayer(): Promise<CompanionUser>;
  execute(action: CompanionAction): Promise<unknown>;
  invalidateUser(): void;
  invalidateShops(): void;
}
export interface ActionJournal {
  hasPending(): boolean;
  begin(action: CompanionAction, at: number): void;
  clear(): void;
}
export interface CompanionOperationPorts {
  gateway: CompanionGateway;
  journal: ActionJournal;
  isCurrent(): boolean;
  onUser(user: CompanionUser): void;
  onStatus(status: ActionStatus): void;
  onShopsInvalidated(): void;
}
export interface ExecuteActionPorts extends CompanionOperationPorts {
  now(): number;
}

export interface WardrobePort {
  scope(): string;
  list(): Preset[];
  save(preset: Preset): void;
  remove(preset: Preset): void;
  apply(plan: OutfitPlan, progress: (done: number, total: number) => void): Promise<void>;
}

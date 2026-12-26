import type { RewardAuditLog } from '../features/progress/adapters/RewardAuditLog.js';
import type { GamifyView } from '../presentation/GamifyView.js';
import type { DiagnosticOperation } from './Diagnostics.js';
import type { DiagnosticFlow } from './diagnosticFlow.js';
import type { CafeExportApi } from './cafeExport.js';

/** Host capabilities required by the ordered plugin shutdown transaction. */
export interface PluginShutdownHost {
  disposed: boolean;
  storageFailed: boolean;
  activitySaveTimer?: ReturnType<typeof setTimeout>;
  editing?: { stop(): void };
  activityLedgerFlow: { stop(): void };
  readingFlow?: { stop(): void };
  timer?: ReturnType<typeof setInterval>;
  stopQueueTimer(): void;
  scanTimer?: ReturnType<typeof setTimeout>;
  taskObserver?: MutationObserver;
  click?: (event: MouseEvent) => void;
  dockClick?: (event: MouseEvent) => void;
  ws?: (event: CustomEvent<{ cmd?: string }>) => void;
  eventBus: {
    off(name: 'ws-main', listener: (event: CustomEvent<{ cmd?: string }>) => void): void;
  };
  persistenceInFlight?: Promise<void>;
  unloadPersistence?: Promise<void>;
  diagnosticFlow: Pick<DiagnosticFlow, 'dispose'>;
  cafe?: { exportApi: Pick<CafeExportApi, 'dispose'> };
  audit?: Pick<RewardAuditLog, 'flush'>;
  view?: Pick<GamifyView, 'destroy' | 'cancelProgressRecovery'>;
  lockAbort?: AbortController;
  releaseLock?: () => void;
  mobileTaskStyle?: HTMLStyleElement;
  persist(): Promise<void>;
  report(error: unknown, operation?: DiagnosticOperation): void;
}

/**
 * Stops host listeners, drains durable progress, then releases the writer lock.
 * The final teardown always runs so a failed save cannot strand the lock.
 */
export function beginPluginShutdown(host: PluginShutdownHost): void {
  if (host.disposed) return;
  host.disposed = true;
  host.view?.cancelProgressRecovery();

  const pendingActivitySave = !!host.activitySaveTimer && !host.storageFailed;
  if (host.activitySaveTimer) clearTimeout(host.activitySaveTimer);
  host.activitySaveTimer = undefined;

  host.editing?.stop();
  host.activityLedgerFlow.stop();
  host.readingFlow?.stop();
  clearInterval(host.timer);
  host.timer = undefined;
  host.stopQueueTimer();
  clearTimeout(host.scanTimer);
  host.scanTimer = undefined;
  host.taskObserver?.disconnect();
  host.taskObserver = undefined;
  if (host.click) document.removeEventListener('click', host.click, true);
  if (host.dockClick) document.removeEventListener('click', host.dockClick, true);
  if (host.ws) host.eventBus.off('ws-main', host.ws);
  host.click = undefined;
  host.dockClick = undefined;
  host.ws = undefined;

  const inFlight = host.persistenceInFlight;
  host.unloadPersistence = (async () => {
    try {
      if (inFlight) await inFlight.catch(() => {});
      if (pendingActivitySave && !host.storageFailed) await host.persist();
    } catch (error) {
      host.report(error, 'progress.persist');
    }
  })().finally(() => {
    host.diagnosticFlow.dispose();
    host.cafe?.exportApi.dispose();
    void host.audit?.flush().catch(() => {});
    host.view?.destroy();
    host.lockAbort?.abort();
    host.releaseLock?.();
    host.releaseLock = undefined;
    host.mobileTaskStyle?.remove();
  });
}

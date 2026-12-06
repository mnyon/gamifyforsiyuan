import { HabiticaError } from '../adapters/habitica/HabiticaError.js';
import type { RewardAuditLog } from '../features/progress/adapters/RewardAuditLog.js';
import { errorMessage } from '../presentation/elements.js';
import type { Diagnostics } from './Diagnostics.js';

export interface ErrorHost {
  diagnostics?: Diagnostics;
  audit?: RewardAuditLog;
  message: string;
  render(): void;
}

export function reportPluginError(host: ErrorHost, error: unknown): void {
  host.diagnostics?.record({
    event: 'plugin.error',
    source: error instanceof HabiticaError ? 'habitica' : 'plugin',
  });
  const message = errorMessage(error);
  host.audit?.record({
    at: Date.now(),
    kind: error instanceof HabiticaError ? 'connection' : 'reward',
    action: 'error',
    message,
  });
  if (!(error instanceof HabiticaError)) host.message = message;
  host.render();
}

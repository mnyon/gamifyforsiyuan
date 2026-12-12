export { Diagnostics } from './diagnostics/Diagnostics.js';
export {
  collectDiagnosticRuntime,
  createDiagnosticSessionId,
  prefersReducedMotion,
} from './diagnostics/DiagnosticRuntime.js';
export { diagnosticCurrent } from './diagnostics/DiagnosticSnapshot.js';
export type { DiagnosticSnapshotSource } from './diagnostics/DiagnosticSnapshot.js';
export type {
  CaretSuppressionReason,
  DiagnosticCurrent,
  DiagnosticEntry,
  DiagnosticErrorKind,
  DiagnosticEvent,
  DiagnosticOperation,
  DiagnosticPluginInfo,
  DiagnosticReportContext,
  DiagnosticRole,
  DiagnosticRuntime,
  EditSkipReason,
  ProgressBlockReason,
  DiagnosticSession,
  ScanStage,
  WriterStage,
} from './diagnostics/DiagnosticTypes.js';

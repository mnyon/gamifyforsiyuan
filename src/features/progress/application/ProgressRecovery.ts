import type { ProgressState, RewardStatus } from '../domain/types.js';

export type ProgressRecoverySource = 'main' | 'backup';
export type ProgressRecoveryChoice = ProgressRecoverySource;
export type ProgressRecoveryProblem =
  'missing' | 'syntax' | 'schema' | 'checksum' | 'backup-invalid';
export type ProgressRecoveryReason =
  'missing-main' | 'main-damaged' | 'backup-damaged' | 'checksum-mismatch';

export interface ProgressRecoveryCandidate {
  source: ProgressRecoverySource;
  available: boolean;
  problem?: ProgressRecoveryProblem;
  target: number | null;
  total: number;
  rewards: Record<RewardStatus, number>;
  activityDays: number;
  generation: number | null;
  checksum: string | null;
}

export interface ProgressRecovery {
  token: string;
  reason: ProgressRecoveryReason;
  candidates: {
    main: ProgressRecoveryCandidate;
    backup: ProgressRecoveryCandidate;
  };
}

/** The writer pauses until a person chooses which intact snapshot to rebuild from. */
export class ProgressStorageRecoveryRequiredError extends Error {
  constructor(readonly recovery: ProgressRecovery) {
    super('主进度与备份需要人工确认，已暂停写入并保留两份原始文件');
    this.name = 'ProgressStorageRecoveryRequiredError';
  }
}

export type RecoverProgress = (
  choice: ProgressRecoveryChoice,
  expectedToken: string,
) => Promise<ProgressState>;

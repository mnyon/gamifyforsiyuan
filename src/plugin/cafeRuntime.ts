import { SiYuanCafePageReader } from '../adapters/siyuan/SiYuanCafePageReader.js';
import { SiYuanKernelClient } from '../adapters/siyuan/SiYuanKernelClient.js';
import { LocalCafeJournal } from '../features/story/adapters/LocalCafeJournal.js';
import { LocalCafeMemory } from '../features/story/adapters/LocalCafeMemory.js';
import { LocalCafePreferences } from '../features/story/adapters/LocalCafePreferences.js';
import { LocalCafeReactionLog } from '../features/story/adapters/LocalCafeReactionLog.js';
import type { ViewOptions } from '../presentation/types.js';
import { createCafeExportApi, type CafeExportApi } from './cafeExport.js';

export interface CafeRuntime {
  journal: LocalCafeJournal;
  memory: LocalCafeMemory;
  reactionLog: LocalCafeReactionLog;
  preferences: LocalCafePreferences;
  exportApi: CafeExportApi;
  viewOptions: Pick<
    ViewOptions,
    | 'cafeJournal'
    | 'cafeMemory'
    | 'cafeReactionLog'
    | 'cafePreferences'
    | 'cafePageReader'
    | 'cafeReadingWindow'
  >;
}

export interface CafeRuntimeOptions {
  key: string;
  locks?: LockManager;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  version: string;
  testMode: boolean;
  readingWindow: () => readonly string[];
  diagnostics: () => unknown;
}

/** Builds the local cafe stores, their view ports and the console-only export API. */
export function createCafeRuntime(options: CafeRuntimeOptions): CafeRuntime {
  const journal = new LocalCafeJournal(options.key, options.storage, options.locks);
  const memory = new LocalCafeMemory(options.key, options.storage, options.locks);
  const reactionLog = new LocalCafeReactionLog(options.key, options.storage, options.locks);
  const preferences = new LocalCafePreferences(options.key, options.storage, options.locks);
  const exportApi = createCafeExportApi(
    {
      journal,
      memory,
      traces: reactionLog,
      preferences,
      version: options.version,
      testMode: options.testMode,
    },
    options.diagnostics,
  );
  return {
    journal,
    memory,
    reactionLog,
    preferences,
    exportApi,
    viewOptions: {
      cafeJournal: journal,
      cafeMemory: memory,
      cafeReactionLog: reactionLog,
      cafePreferences: preferences,
      cafePageReader: new SiYuanCafePageReader(new SiYuanKernelClient()),
      cafeReadingWindow: options.readingWindow,
    },
  };
}

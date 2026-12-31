import { SiYuanCafePageReader } from '../adapters/siyuan/SiYuanCafePageReader.js';
import { SiYuanKernelClient } from '../adapters/siyuan/SiYuanKernelClient.js';
import { SiYuanCafeReply } from '../adapters/siyuan/SiYuanCafeReply.js';
import { LocalCafeJournal } from '../features/story/adapters/LocalCafeJournal.js';
import { LocalCafeMapLines } from '../features/story/adapters/LocalCafeMapLines.js';
import { LocalCafeMemory } from '../features/story/adapters/LocalCafeMemory.js';
import { LocalCafeNotice } from '../features/story/adapters/LocalCafeNotice.js';
import { LocalCafePreferences } from '../features/story/adapters/LocalCafePreferences.js';
import { LocalCafeReactionLog } from '../features/story/adapters/LocalCafeReactionLog.js';
import { LocalCafeReplyQuota } from '../features/story/adapters/LocalCafeReplyQuota.js';
import { SiYuanCafeAiConfig } from '../features/story/adapters/SiYuanCafeAiConfig.js';
import { SiYuanOpenAiCompatibleCafeReply } from '../adapters/siyuan/SiYuanOpenAiCompatibleCafeReply.js';
import { CafeMapNarrator } from '../features/story/application/CafeMapNarrator.js';
import { CafeNoticeTracker } from '../features/story/application/CafeNotice.js';
import type { CafeJournalStore } from '../features/story/application/CafeJournal.js';
import { createUuid } from '../features/progress/domain/uuid.js';
import type { ViewOptions } from '../presentation/types.js';
import { createCafeExportApi, type CafeExportApi } from './cafeExport.js';

export interface CafeRuntime {
  journal: CafeJournalStore;
  memory: LocalCafeMemory;
  reactionLog: LocalCafeReactionLog;
  preferences: LocalCafePreferences;
  aiConfig: SiYuanCafeAiConfig;
  mapLines: LocalCafeMapLines;
  notice: LocalCafeNotice;
  noticeTracker: CafeNoticeTracker;
  narrator: CafeMapNarrator;
  exportApi: CafeExportApi;
  viewOptions: Pick<
    ViewOptions,
    | 'cafeJournal'
    | 'cafeMemory'
    | 'cafeReactionLog'
    | 'cafePreferences'
    | 'cafeAi'
    | 'cafePageReader'
    | 'cafeReadingWindow'
    | 'cafeReply'
    | 'cafeNarrator'
    | 'cafeNotice'
  >;
}

export interface CafeRuntimeOptions {
  key: string;
  workspaceName: string;
  locks?: LockManager;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  journal?: CafeJournalStore;
  version: string;
  testMode: boolean;
  readingWindow: import('../features/story/application/CafeChatPorts.js').CafeReadingWindow;
  diagnostics: () => unknown;
  model?: boolean;
  onRichReplyFailed?: import('../features/story/application/CafeChatPorts.js').CafeAiIntegration['onReplyFailed'];
}

/** Builds the cafe stores, their view ports and the console-only export API. */
export function createCafeRuntime(options: CafeRuntimeOptions): CafeRuntime {
  const journal =
    options.journal ?? new LocalCafeJournal(options.key, options.storage, options.locks);
  const memory = new LocalCafeMemory(options.key, options.storage, options.locks);
  const reactionLog = new LocalCafeReactionLog(options.key, options.storage, options.locks);
  const preferences = new LocalCafePreferences(options.key, options.storage, options.locks);
  const aiConfig = new SiYuanCafeAiConfig(options.workspaceName);
  const openAiReply = new SiYuanOpenAiCompatibleCafeReply(aiConfig);
  const replyQuota = new LocalCafeReplyQuota(options.key, options.storage, options.locks);
  const mapLines = new LocalCafeMapLines(options.key, options.storage, options.locks);
  const notice = new LocalCafeNotice(options.key, options.storage, options.locks);
  const noticeTracker = new CafeNoticeTracker({
    store: notice,
    newId: createUuid,
    cadence: () => preferences.read().cadence ?? 'natural',
  });
  const pageReader = new SiYuanCafePageReader(new SiYuanKernelClient());
  const model = options.model === true ? new SiYuanCafeReply() : undefined;
  const narrator = new CafeMapNarrator({
    memories: memory,
    preferences,
    pages: pageReader,
    lines: mapLines,
    reason: model ? (turn) => model.mapReason(turn) : undefined,
  });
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
    aiConfig,
    mapLines,
    notice,
    noticeTracker,
    narrator,
    exportApi,
    viewOptions: {
      cafeJournal: journal,
      cafeMemory: memory,
      cafeReactionLog: reactionLog,
      cafePreferences: preferences,
      cafeAi: {
        config: aiConfig,
        connection: openAiReply,
        reply: openAiReply,
        quota: replyQuota,
        onReplyFailed: options.onRichReplyFailed,
      },
      cafePageReader: pageReader,
      cafeReadingWindow: options.readingWindow,
      cafeReply: model ? (turn) => model.reply(turn) : undefined,
      cafeNarrator: narrator,
      cafeNotice: notice,
    },
  };
}

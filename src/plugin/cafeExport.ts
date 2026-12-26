import type { CafeJournalStore } from '../features/story/application/CafeJournal.js';
import type {
  CafeMemoryStore,
  CafePreferences,
  CafePreferencesStore,
  CafeReactionLogStore,
} from '../features/story/application/CafeChatPorts.js';
import { cafeMemorySourceReadingWindow } from '../features/story/domain/CafeMemory.js';

export interface CafeExportSources {
  journal: CafeJournalStore;
  memory: CafeMemoryStore;
  traces: CafeReactionLogStore;
  preferences: CafePreferencesStore;
  version: string;
  testMode: boolean;
  now?: () => number;
}

export interface CafeExportOptions {
  notes?: boolean;
  diagnostics?: boolean;
}

export interface CafeExportSummary {
  visits: number;
  entries: number;
  memories: number;
  traces: number;
  preferences: CafePreferences;
}

export interface CafeExportApi {
  summary(): CafeExportSummary;
  export(options?: CafeExportOptions): string;
  download(options?: CafeExportOptions): void;
  dispose(): void;
}

function timestamp(now: number): string {
  return new Date(now)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
    .replace('T', '-');
}

/** Console-only developer export: never shown in the UI and never uploaded automatically. */
export function createCafeExportApi(
  sources: CafeExportSources,
  diagnostics?: () => unknown,
): CafeExportApi {
  const now = sources.now ?? Date.now;
  const summary = (): CafeExportSummary => {
    const visits = sources.journal.read();
    return {
      visits: visits.length,
      entries: visits.reduce((total, visit) => total + visit.entries.length, 0),
      memories: sources.memory.read().length,
      traces: sources.traces.read().length,
      preferences: sources.preferences.read(),
    };
  };
  const build = (options: CafeExportOptions = {}) => {
    const visits = sources.journal.read();
    const memory = sources.memory
      .read()
      .filter((entry) => options.notes || entry.source !== cafeMemorySourceReadingWindow);
    const traces = sources.traces.read();
    return {
      version: 1,
      generatedAt: new Date(now()).toISOString(),
      plugin: { version: sources.version, build: sources.testMode ? 'test' : 'production' },
      preferences: sources.preferences.read(),
      counts: {
        visits: visits.length,
        entries: visits.reduce((total, visit) => total + visit.entries.length, 0),
        memories: memory.length,
        traces: traces.length,
      },
      visits,
      memory,
      traces,
      ...(options.diagnostics && diagnostics ? { diagnostics: diagnostics() } : {}),
    };
  };
  const api: CafeExportApi = {
    summary,
    export: (options) => JSON.stringify(build(options), null, 2),
    download: (options) => {
      const url = URL.createObjectURL(
        new Blob([api.export(options)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `gamify-cafe-${timestamp(now())}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    dispose: () => {
      const holder = globalThis as { __gamifyCafe?: CafeExportApi };
      if (holder.__gamifyCafe === api) delete holder.__gamifyCafe;
    },
  };
  (globalThis as { __gamifyCafe?: CafeExportApi }).__gamifyCafe = api;
  return api;
}

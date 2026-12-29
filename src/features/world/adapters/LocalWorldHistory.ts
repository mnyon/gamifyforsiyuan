import {
  emptyHistory,
  measureAtlas,
  observe,
  parseHistory,
  type HistoryState,
  type HistoryAtlas,
} from '../application/history/WorldHistory.js';

type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
type Defer = (run: () => void) => () => void;
const idle: Defer = (run) => {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(run, { timeout: 500 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 16);
  return () => clearTimeout(id);
};

/** Device-specific and scoped to a single workspace. Only complete scans commit. */
export class LocalWorldHistory {
  private readonly key: string;
  private cancel?: () => void;
  private generation = 0;
  private listeners = new Set<() => void>();
  message = '';
  constructor(
    scope: string,
    private readonly storage?: StoragePort,
    private readonly defer: Defer = idle,
  ) {
    this.key = scope + ':world-history:v1';
  }
  private get store() {
    return this.storage ?? globalThis.localStorage;
  }
  read() {
    const raw = this.store.getItem(this.key);
    return raw === null ? emptyHistory() : parseHistory(JSON.parse(raw));
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private publish(text: string) {
    this.message = text;
    for (const fn of this.listeners) fn();
  }
  stop() {
    this.generation++;
    this.cancel?.();
    this.cancel = undefined;
  }
  change(mode: 'pause' | 'resume' | 'reset') {
    this.stop();
    try {
      const state = this.read();
      this.save(
        mode === 'reset'
          ? { ...emptyHistory(), paused: state.paused }
          : { ...state, paused: mode === 'pause' },
      );
      this.publish(mode === 'reset' ? '本机记录已清空。' : '');
    } catch {
      this.publish('无法保存设置，已有记录未覆盖。');
    }
  }
  private save(state: HistoryState) {
    this.store.setItem(this.key, JSON.stringify(parseHistory(state)));
  }
  index(atlas: HistoryAtlas, at = Date.now()) {
    this.stop();
    const gen = this.generation;
    const job = measureAtlas(atlas, at);
    let started = false;
    let base: HistoryState | undefined;
    const step = () => {
      if (gen !== this.generation) return;
      try {
        if (!started) {
          base = this.read();
          if (base.paused) {
            this.publish('');
            return;
          }
          started = true;
        }
        const result = job.next();
        if (!result.done) {
          this.cancel = this.defer(step);
          return;
        }
        const before = this.read();
        if (base?.entries.at(-1)?.at !== before.entries.at(-1)?.at || before.paused) {
          this.publish('');
          return;
        }
        const after = observe(before, result.value);
        if (after !== before) this.save(after);
        this.publish('');
      } catch {
        this.publish('无法更新编年史，原记录已保留。');
      }
    };
    this.cancel = this.defer(step);
    this.publish('正在整理这次观察…');
  }
}

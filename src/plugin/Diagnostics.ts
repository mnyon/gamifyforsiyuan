type DiagnosticEvent =
  | { event: 'writer.started' }
  | {
      event: 'guild.command';
      command: 'draw' | 'reroll' | 'choose' | 'abandon' | 'prefer';
      ok: boolean;
    }
  | {
      event: 'todo.scan';
      rows: number;
      localChanges: number;
      ordinaryConfirmed: number;
      invalidCreated: number;
      tooNew: number;
      guildPending: number;
      guildMatched: number;
      guildRequired: number;
      guildCutoff?: string;
    }
  | { event: 'todo.scanFailed' }
  | { event: 'guild.completed'; rewardEntries: number }
  | { event: 'reward.status'; status: string; count: number }
  | { event: 'plugin.error'; source: 'habitica' | 'plugin' };

type Entry = DiagnosticEvent & { at: number };
const MAX_ENTRIES = 500;

/** Local, bounded diagnostic history. Event payloads contain only operational metadata. */
export class Diagnostics {
  private fallback: Entry[] | undefined;

  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly key: string,
    private readonly platform: 'mobile' | 'desktop',
  ) {}

  private read(): Entry[] {
    if (this.fallback) return this.fallback;
    try {
      const entries: unknown = JSON.parse(this.storage.getItem(this.key) ?? '[]');
      return Array.isArray(entries) ? entries.slice(-MAX_ENTRIES) : [];
    } catch {
      return [];
    }
  }

  record(event: DiagnosticEvent): void {
    const entry = { ...event, at: Date.now() };
    console.debug('[gamify] diagnostic', entry);
    const entries = [...this.read(), entry].slice(-MAX_ENTRIES);
    try {
      this.storage.setItem(this.key, JSON.stringify(entries));
      this.fallback = undefined;
    } catch {
      this.fallback = entries;
    }
  }

  export(): string {
    return JSON.stringify(
      {
        version: 1,
        platform: this.platform,
        storage: this.fallback ? 'memory' : 'local',
        entries: this.read(),
      },
      null,
      2,
    );
  }
}

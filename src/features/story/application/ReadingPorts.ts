import type { NoteSignal } from '../domain/ReadingSignal.js';
import type { ReadingState } from '../domain/ReadingState.js';

export interface ReadingStateStore {
  read(): ReadingState;
  update(change: (current: ReadingState) => ReadingState): Promise<void>;
}

export interface ReadingSignalReader {
  read(pageIds: readonly string[]): Promise<readonly NoteSignal[]>;
}

export interface ReadingClock {
  now(): number;
}

export interface ReadingRandom {
  next(): number;
}

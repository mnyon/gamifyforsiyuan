import { emptyReadingPresence, type ReadingPresenceState } from './ReadingPresence.js';
import { emptyReadingWindow, type ReadingWindow } from './ReadingWindow.js';

export interface ReadingState {
  readingWindow: ReadingWindow;
  presence: ReadingPresenceState;
}

export function emptyReadingState(): ReadingState {
  return { readingWindow: emptyReadingWindow(), presence: emptyReadingPresence() };
}

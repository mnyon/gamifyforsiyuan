export interface ImageSpec {
  width: number;
  height: number;
}

/** Per-stage elapsed milliseconds, measured from command start. */
export interface Timings {
  [stage: string]: number;
}

export interface LogSink {
  (message: string): void;
}

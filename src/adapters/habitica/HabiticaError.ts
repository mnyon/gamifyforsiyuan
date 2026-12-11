export type HabiticaConnectionIssue = 'credentials-rejected' | 'unavailable';

export class HabiticaError extends Error {
  constructor(
    message: string,
    readonly uncertain = false,
    readonly connectionIssue?: HabiticaConnectionIssue,
  ) {
    super(message);
  }
}

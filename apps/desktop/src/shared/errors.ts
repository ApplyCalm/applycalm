// What the main process tells the page of the errors nothing caught since the app started
// (ARCHITECTURE §9).

export interface ErrorsSeen {
  /** How many came since the app started, or since the person last dismissed them. */
  readonly count: number;
  /** When the first and the latest came, as ISO times. */
  readonly first: string;
  readonly last: string;
  /** The log file that holds each one's time and stack. */
  readonly file: string;
  /** False when the latest could not be written to the log file. */
  readonly written: boolean;
}

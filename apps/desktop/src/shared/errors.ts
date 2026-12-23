// What the main process tells the page of the errors nothing caught since the app started
// (ARCHITECTURE §9).
import { Schema } from "effect";

export const ErrorsSeenSchema = Schema.Struct({
  openCodeCleanup: Schema.optionalKey(Schema.Literal(true)),
  openCodeCheckOnly: Schema.optionalKey(Schema.Literal(true)),
  /** Set when this start went back from a restored workspace to the one before it. */
  restoreUndone: Schema.optionalKey(Schema.Literal(true)),
  /** Set when the window's page crashed or got stuck, and came back. */
  windowBack: Schema.optionalKey(Schema.Literal(true)),
  /** How many came since the app started, or since the person last dismissed them. */
  count: Schema.Number,
  /** When the first and the latest came, as ISO times. */
  first: Schema.String,
  last: Schema.String,
  /** The log file that holds each one's time and stack. */
  file: Schema.String,
  /** False when the latest could not be written to the log file. */
  written: Schema.Boolean,
});

export type ErrorsSeen = typeof ErrorsSeenSchema.Type;

/** The errors the main process gives, or undefined for none, which IPC carries as null. */
export const parseErrorsSeen = Schema.decodeUnknownSync(Schema.NullOr(ErrorsSeenSchema));

/** What the page asks of the main process about those errors. */
export interface ErrorsBridge {
  /** The errors nothing caught since the app started or the person dismissed them, if any. */
  readonly getErrors: () => Promise<ErrorsSeen | undefined>;
  /** The person's Dismiss: the page shows none until the next error. */
  readonly dismissErrors: () => Promise<void>;
  /** The person's Show log file: the system's file manager opens its folder, with it chosen. */
  readonly showErrorLog: () => Promise<void>;
  /** Calls `listener` at each error nothing caught, and returns the way to stop. */
  readonly onErrorsChanged: (listener: () => void) => () => void;
}

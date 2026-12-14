// Why Codex says a turn failed, as T3 Code's Codex adapter keeps a provider's failure for the
// person to read (gap review of 2026-12-13, finding 22).
import { Data, Option, Schema } from "effect";

/** Codex ended the turn as failed, and said why in `message`. */
export class CodexTurnFailed extends Data.TaggedError("CodexTurnFailed")<{
  readonly message: string;
}> {}

/** The most characters of Codex's words a run keeps, so a long error does not fill the feed. */
export const SAID_MAX = 1000;

// Codex's TurnError, of which the person reads only words (codex-schema, TurnError).
const TurnError = Schema.Struct({
  message: Schema.String,
  additionalDetails: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
const ErrorNotice = Schema.Struct({
  error: Schema.Unknown,
  willRetry: Schema.Boolean,
  turnId: Schema.String,
});
const readError = Schema.decodeUnknownOption(TurnError);
const readNotice = Schema.decodeUnknownOption(ErrorNotice);

/**
 * What Codex said in `error`: its details, else its message, as T3 Code reads a provider's failure.
 * Nothing when it said nothing.
 */
export function wordsOfError(error: unknown): string | undefined {
  const read = readError(error);
  if (Option.isNone(read)) return undefined;
  const details = read.value.additionalDetails?.trim() ?? "";
  const words = details === "" ? read.value.message.trim() : details;
  return words === "" ? undefined : Array.from(words).slice(0, SAID_MAX).join("");
}

/** The words of an `error` Codex sent that ends turn `turnId`, as one it does not try again. */
export function lastError(params: unknown, turnId: string): string | undefined {
  const notice = readNotice(params);
  if (Option.isNone(notice) || notice.value.willRetry || notice.value.turnId !== turnId)
    return undefined;
  return wordsOfError(notice.value.error);
}

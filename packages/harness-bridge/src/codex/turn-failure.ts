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

/** An error Codex sent that it does not try again: its message, and the words the person reads. */
export interface LastError {
  readonly message: string;
  readonly words: string;
}

/**
 * The `error` Codex sent that ends turn `turnId`, as one it does not try again. Its details go
 * before its message, as T3 Code reads a provider's failure.
 */
export function lastError(params: unknown, turnId: string): LastError | undefined {
  const notice = readNotice(params);
  if (Option.isNone(notice) || notice.value.willRetry || notice.value.turnId !== turnId)
    return undefined;
  const read = readError(notice.value.error);
  if (Option.isNone(read)) return undefined;
  const details = read.value.additionalDetails?.trim() ?? "";
  return { message: read.value.message, words: details === "" ? read.value.message : details };
}

/**
 * Why a failed turn ended, from its own `error` and the `last` error before it. As T3 Code does,
 * the error before it speaks when the turn's own message is missing or the same, and else the
 * turn's own message does. Nothing when that says nothing.
 */
export function whyFailed(error: unknown, last: LastError | undefined): string | undefined {
  const own = Option.getOrUndefined(readError(error))?.message;
  const words = (
    last !== undefined && (own === undefined || own === last.message) ? last.words : own
  )?.trim();
  return words === undefined || words === ""
    ? undefined
    : Array.from(words).slice(0, SAID_MAX).join("");
}

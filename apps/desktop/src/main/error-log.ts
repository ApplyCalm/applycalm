// The log file of the errors nothing caught in the main process, and what the page shows of them
// (ARCHITECTURE §9). It is written at once, since the process may be failing as it writes.
import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { inspect } from "node:util";
import type { ErrorsSeen } from "../shared/errors.ts";
import { isFileError } from "./file-errors.ts";

/** How an error reached the top: Node's name for the event, or the app's start. */
export type ErrorKind = "uncaughtException" | "unhandledRejection" | "start";

export interface ErrorLog {
  readonly file: string;
  /** Writes `error` to the file, and gives what the page shows of the errors since Dismiss. */
  readonly write: (error: unknown, kind: ErrorKind, at: Date) => ErrorsSeen;
  /** What the page shows, or undefined when no error came since the start or Dismiss. */
  readonly seen: () => ErrorsSeen | undefined;
  readonly dismiss: () => void;
}

// An error that comes in a loop would fill the disk, so a full file moves aside, as T3 Code's
// logs do, and only the one before it is kept.
const LIMIT_BYTES = 1_000_000;

/** Adds `entry` to `file`, or gives false when the system refuses the folder or the file. */
function append(file: string, entry: string): boolean {
  try {
    // An error may carry the person's data, so only they may read the log (council on 115).
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const size = statSync(file, { throwIfNoEntry: false })?.size ?? 0;
    if (size > 0 && size + Buffer.byteLength(entry) > LIMIT_BYTES) renameSync(file, `${file}.1`);
    appendFileSync(file, entry, { mode: 0o600 });
    return true;
  } catch (error) {
    if (isFileError(error)) return false;
    throw error;
  }
}

// An error longer than the file's limit keeps its start, so one error alone cannot pass the limit.
// A character takes at most three bytes in UTF-8, and the line before it takes under 100.
const LONGEST_CHARS = Math.floor(LIMIT_BYTES / 3) - 100;

/**
 * What the file and the terminal say of `error`. A value whose own description throws would throw
 * again inside the handler, which ends the app, so its kind is said instead.
 */
export function described(error: unknown): string {
  try {
    const text = inspect(error);
    return Buffer.byteLength(text) > LIMIT_BYTES - 100 ? text.slice(0, LONGEST_CHARS) : text;
  } catch {
    return `A thrown ${typeof error} whose description threw in turn`;
  }
}

export function errorLog(file: string): ErrorLog {
  let seen: ErrorsSeen | undefined;
  return {
    file,
    write: (error, kind, at) => {
      const time = at.toISOString();
      const written = append(file, `${time} ${kind}\n${described(error)}\n\n`);
      seen = {
        count: (seen?.count ?? 0) + 1,
        first: seen?.first ?? time,
        last: time,
        file,
        written,
      };
      return seen;
    },
    seen: () => seen,
    dismiss: () => {
      seen = undefined;
    },
  };
}

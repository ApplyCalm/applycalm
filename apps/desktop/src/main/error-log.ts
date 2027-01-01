// The log file of errors reported by the main process, and what the page shows of them
// (ARCHITECTURE §9). It is written at once, since the process may be failing as it writes.
import {
  closeSync,
  constants,
  fstatSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { dirname } from "node:path";
import { inspect } from "node:util";
import type { ErrorsSeen } from "../shared/errors.ts";
import { type ErrorFact, errorFact } from "./error-facts.ts";
import { isFileError } from "./file-errors.ts";
import { combinedFailures, isStopFailure } from "./turn-ends.ts";

/** The event or app operation that reported the error. */
export type ErrorKind =
  | "uncaughtException"
  | "unhandledRejection"
  | "start"
  | "jobAction"
  | "jobCleanup"
  | "openCodeCleanup"
  | "openCodeCleanupModels"
  | "takeControl"
  | "restoreUndone"
  | "windowBack";

export interface ErrorLog {
  readonly file: string;
  /** A repeated report returns the original notice without reopening it after Dismiss. */
  readonly write: (error: unknown, kind: ErrorKind, at: Date) => ErrorsSeen;
  /** What the page shows, or undefined when no error came since the start or Dismiss. */
  readonly seen: () => ErrorsSeen | undefined;
  readonly dismiss: () => void;
  /** What a problem report may say of the last errors since the start, the newest last. */
  readonly recent: () => readonly ErrorFact[];
}

const KEPT_FACTS = 5;

// An error that comes in a loop would fill the disk, so a full file moves aside, as T3 Code's
// logs do, and only the one before it is kept.
const LIMIT_BYTES = 1_000_000;

/**
 * Moves what the open `file` holds to `file.1` when `entry` would take it past the limit. It reads
 * and empties the open file, never its path again, so no other file can come between (CodeQL, 115).
 */
function makeRoom(fd: number, file: string, entry: Buffer): void {
  const { size } = fstatSync(fd);
  if (size === 0 || size + entry.length <= LIMIT_BYTES) return;
  writeFileSync(`${file}.1`, readFileSync(fd), { mode: 0o600 });
  ftruncateSync(fd, 0);
}

// A second copy of the app can write at the same moment, and with O_APPEND neither writes over the
// other. Windows refuses to empty a file that is open that way, so there an entry names its place.
const APPENDS = process.platform !== "win32";
const FLAGS = constants.O_RDWR | constants.O_CREAT | (APPENDS ? constants.O_APPEND : 0);

function writeAtEnd(fd: number, entry: Buffer): void {
  const end = fstatSync(fd).size;
  for (let done = 0; done < entry.length;)
    done += writeSync(fd, entry, done, entry.length - done, APPENDS ? null : end + done);
}

/** Adds `entry` to `file`, or gives false when the system refuses the folder or the file. */
function append(file: string, entry: string): boolean {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    // An error may carry the person's data, so only they may read the log (council on 115).
    const fd = openSync(file, FLAGS, 0o600);
    try {
      const bytes = Buffer.from(entry);
      makeRoom(fd, file, bytes);
      writeAtEnd(fd, bytes);
    } finally {
      closeSync(fd);
    }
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
    // The aggregate and its errors array add two levels above each failure's own cause.
    const text = error instanceof AggregateError ? inspect(error, { depth: 4 }) : inspect(error);
    return Buffer.byteLength(text) > LIMIT_BYTES - 100 ? text.slice(0, LONGEST_CHARS) : text;
  } catch {
    return `A thrown ${typeof error} whose description threw in turn`;
  }
}

// An empty model check must never replace a warning about the person's documents.
function deletionNotice(kind: ErrorKind, seen: ErrorsSeen | undefined) {
  if (kind === "openCodeCleanup" || (seen?.openCodeCleanup && !seen.openCodeCheckOnly))
    return { openCodeCleanup: true } as const;
  if (kind === "openCodeCleanupModels" || seen?.openCodeCheckOnly)
    return { openCodeCleanup: true, openCodeCheckOnly: true } as const;
  return {};
}

// The person reads that their old workspace is back until they dismiss it, whatever comes after.
const restoreNotice = (kind: ErrorKind, seen: ErrorsSeen | undefined) =>
  kind === "restoreUndone" || seen?.restoreUndone ? ({ restoreUndone: true } as const) : {};

// A page that came back has lost what was typed in it, which the person reads until they dismiss it.
const windowNotice = (kind: ErrorKind, seen: ErrorsSeen | undefined) =>
  kind === "windowBack" || seen?.windowBack ? ({ windowBack: true } as const) : {};

const holdsStop = (error: unknown) =>
  isStopFailure(error) ||
  (typeof error === "object" && error !== null && combinedFailures(error) !== undefined);

/** The causes an aggregate names. Reading them can throw, which the handler must never do. */
function causesOf(error: unknown): readonly unknown[] {
  try {
    return error instanceof AggregateError ? [...error.errors] : [];
  } catch {
    return [];
  }
}

/** What a report may say of the last errors, kept while the app runs and written nowhere. */
function lastFacts(app: string | undefined) {
  let facts: readonly ErrorFact[] = [];
  return {
    add: (error: unknown, kind: ErrorKind, at: Date) => {
      facts = [...facts, errorFact(error, { kind, at, app })].slice(-KEPT_FACTS);
    },
    recent: () => facts,
  };
}

/** The log in `file`. `app` is the folder of the app's own built files, which a report may name. */
export function errorLog(file: string, app?: string): ErrorLog {
  let seen: ErrorsSeen | undefined;
  const last = lastFacts(app);
  const reported = new WeakMap<object, ErrorsSeen>();
  const log: ErrorLog = {
    file,
    write: (error, kind, at) => {
      const causes = kind === "takeControl" ? causesOf(error) : [];
      const [lookup, stop] = causes;
      // Take control, a posting check, Quit and the turn itself can await the same shutdown.
      if (!isStopFailure(error) && causes.length === 2 && isStopFailure(stop) && reported.has(stop))
        return log.write(lookup, kind, at);
      const fromJob = kind === "unhandledRejection" || kind === "jobAction";
      const shared = fromJob || (kind === "takeControl" && holdsStop(error));
      if (shared && typeof error === "object" && error !== null) {
        const original = reported.get(error);
        if (original !== undefined) {
          if (!isStopFailure(error)) reported.delete(error);
          return original;
        }
        const group = combinedFailures(error);
        if (group) {
          // Count each cause once, whichever of Quit or cleanup reports the stop first.
          const [first, ...rest] = group;
          let notice = log.write(first, kind, at);
          for (const cause of rest) notice = log.write(cause, kind, at);
          return seen ?? notice;
        }
      }
      const time = at.toISOString();
      last.add(error, kind, at);
      const written = append(file, `${time} ${kind}\n${described(error)}\n\n`);
      seen = {
        ...deletionNotice(kind, seen),
        ...restoreNotice(kind, seen),
        ...windowNotice(kind, seen),
        count: (seen?.count ?? 0) + 1,
        first: seen?.first ?? time,
        last: time,
        file,
        written,
      };
      if (fromJob && isStopFailure(error)) reported.set(error, seen);
      if (kind === "takeControl") {
        for (const cause of [error, ...causes]) {
          if (typeof cause === "object" && cause !== null) reported.set(cause, seen);
        }
      }
      return seen;
    },
    seen: () => seen,
    dismiss: () => {
      seen = undefined;
    },
    recent: last.recent,
  };
  return log;
}

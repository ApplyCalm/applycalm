// What an AI tool says of the person's usage limit, read only from the messages it sends anyway, as
// T3 Code's adapters read them (T3_FEATURES §3). ApplyCalm asks no vendor for it.

import { Option, Schema } from "effect";

/** One limit of the person's plan, as the tool last told of it. */
export interface LimitWindow {
  /** How long the limit counts, such as 300 for five hours, or null when the tool did not say. */
  readonly minutes: number | null;
  /** How much of it is used, from 0 to 100. */
  readonly usedPercent: number;
  readonly resetsAt?: string;
  /** Work goes on once all of it is used, as the person pays for more on top of the plan. */
  readonly goesOn?: true;
}

/** Hears the limits a tool tells of while it works, each time the ones it told of then. */
export type HearsLimits = (windows: readonly LimitWindow[]) => void;

/** The limit a turn ended at: what the tool said, if anything, and when it resets if it said so. */
export interface Limit {
  readonly said?: string;
  readonly resetsAt?: string;
}

/** The most characters of a tool's words a run keeps, so a long error does not fill the feed. */
const SAID_MAX = 1000;

export const shortened = (words: string) =>
  Array.from(words.trim()).slice(0, SAID_MAX).join("").trim();

/** The time `seconds` after 1970 as a run keeps it, or nothing when it is no time. */
export function secondsAt(seconds: number | null | undefined): string | undefined {
  if (seconds === null || seconds === undefined || !(seconds > 0)) return undefined;
  const at = new Date(seconds * 1000);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
}

/** When the last of the limits that `resets` tells of ends, or nothing when one tells no time. */
export const latestOf = (resets: readonly (number | null | undefined)[]) =>
  resets.map(secondsAt).includes(undefined)
    ? undefined
    : secondsAt(Math.max(0, ...resets.map(Number)));

export const limitOf = (said: string, resetsAt: string | undefined): Limit => ({
  ...(shortened(said) === "" ? {} : { said: shortened(said) }),
  ...(resetsAt === undefined ? {} : { resetsAt }),
});

// T3 Code's patterns for a provider that gives an error's words and no kind.
const HIT = /^You've hit your [^\n·]*\blimit\b/u;
const NAMED =
  /\b(?:usage|rate)[ _-]?limit|\btoo[ _]many[ _]requests\b|\bquota\b|\busage exceeded\b|\bfree messages\b/iu;
const RESETS = /\bResets at ((\d{4}-\d\d-\d\d)T[\d:.]+(?:Z|[+-]\d\d:\d\d))\.?\s*$/iu;

/** Whether a calendar has the day `written`, as a date it does not have moves on to one it has. */
function isDay(written: string): boolean {
  const at = new Date(`${written}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(written);
}

/** The limit the words of a tool's own error name, or nothing when they name none. */
export function limitIn(error: string): Limit | undefined {
  const words = error.trim();
  if (!HIT.test(words) && !NAMED.test(words)) return undefined;
  const [, written = "", day = ""] = RESETS.exec(words) ?? [];
  const at = new Date(isDay(day) ? written : Number.NaN);
  return limitOf(words, Number.isNaN(at.getTime()) ? undefined : at.toISOString());
}

const Part = Schema.optionalKey(Schema.Unknown);
const partsIn = Schema.decodeUnknownOption(
  Schema.Struct({
    message: Part,
    result: Part,
    details: Part,
    error: Part,
    data: Part,
    status: Part,
    statusCode: Part,
    api_error_status: Part,
  }),
);

/** The words of `error` and of what it holds, and whether a server answered with "too many". */
function readError(error: unknown, deep = 0): { words: readonly string[]; busy: boolean } {
  if (typeof error === "string") return { words: [error], busy: false };
  const parts = Option.getOrUndefined(partsIn(error));
  if (parts === undefined || deep > 3) return { words: [], busy: false };
  const { message, result, details, error: inner, data, ...status } = parts;
  const held = [message, result, details, inner, data].map((part) => readError(part, deep + 1));
  return {
    words: held.flatMap(({ words }) => words),
    busy: Object.values(status).includes(429) || held.some(({ busy }) => busy),
  };
}

/** The limit that an error a tool sent names, in its own words or in those it holds. */
export function limitOfError(error: unknown): Limit | undefined {
  const { words, busy } = readError(error);
  const all = words.flatMap((said) => limitIn(said) ?? []);
  // The first words can name the limit alone, and those inside them tell when it resets.
  const named = all.find(({ resetsAt }) => resetsAt !== undefined) ?? all[0];
  return named ?? (busy ? limitOf(words[0] ?? "", undefined) : undefined);
}

const AGAIN =
  /\btry again at (?:([A-Z][a-z]{2}) (\d{1,2})(?:st|nd|rd|th), (\d{4}) )?(\d{1,2}):(\d{2}) ([AP]M)/iu;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * The time Codex's words tell the person to try again at. Codex writes it in the computer's own
 * zone and drops the seconds, so the minute after it is the first that is surely past the limit.
 */
export function resetIn(words: string, now: Date): string | undefined {
  const [, month, day, year, hour, minute, half] = AGAIN.exec(words) ?? [];
  if (hour === undefined || minute === undefined) return undefined;
  if (Number(hour) < 1 || Number(hour) > 12 || Number(minute) > 59) return undefined;
  const hours = (Number(hour) % 12) + (half?.toUpperCase() === "PM" ? 12 : 0);
  const at = new Date(now);
  if (month !== undefined) {
    const named = MONTHS.indexOf(month.toLowerCase());
    at.setFullYear(Number(year), named, Number(day));
    // A date that no calendar has moves on to one that it does have.
    if (at.getMonth() !== named || at.getDate() !== Number(day)) return undefined;
  }
  at.setHours(hours, Number(minute) + 1, 0, 0);
  if (month === undefined && at <= now) at.setDate(at.getDate() + 1);
  return at.toISOString();
}

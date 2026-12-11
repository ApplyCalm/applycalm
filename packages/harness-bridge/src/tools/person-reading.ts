// How person-only.ts has the guard read a question's names, within a limit of the guard's work.
// A change here is the owner's to read line by line (AGENTS.md, rule 28).
import { type FieldWords, isSensitive, ODD_MARKS } from "@applycalm/browser-engine/guard/sensitive";
import type { Reader } from "./person-held.ts";

/** A reader, a check of one field's words, and whether they read past their limit. */
export type Reading = {
  readonly read: Reader;
  readonly check: (field: FieldWords) => boolean;
  readonly over: () => boolean;
  readonly short: (name: string) => boolean;
};

// What one reading costs the guard: 300 for each text and each of its characters, and that again
// for each bracket it holds, as the guard reads each bracket's words too, in the form NFKC gives
// each sign, as the guard reads "⒜" as "(a)".
const CALL = 15_000;
const weightOf = (text: string): number => {
  const read = text.normalize("NFKC");
  return (300 + read.length) * (1 + (read.match(/[([{]/gu)?.length ?? 0));
};
// The guard reads all of a field's texts twice when one has such marks (sensitive.ts).
const timesOf = (texts: readonly string[]): number =>
  texts.some((text) => ODD_MARKS.test(text)) ? 2 : 1;
// The most units one reading of the guard takes, so the time is read again between readings.
const RUN_MOST = 2_000_000;

/** `groups` in runs of at most RUN_MOST units by `costOf`, or of one group that costs more. */
function runsOf(groups: readonly string[], costOf: (group: string) => number): string[][] {
  const runs: string[][] = [];
  let run: string[] = [];
  let units = 0;
  for (const group of groups) {
    if (run.length > 0 && units + costOf(group) > RUN_MOST) {
      runs.push(run);
      [run, units] = [[], 0];
    }
    run.push(group);
    units += costOf(group);
  }
  return run.length === 0 ? runs : [...runs, run];
}
// How long a question and its draft are read for, in the work of the thread that reads them
// (person-read.ts), as the units above miss some ways the guard's work grows.
export const READ_MS = 10_000;

/** The milliseconds this thread worked since `since`. */
export function workedSince(since: NodeJS.CpuUsage): number {
  const { user, system } = process.threadCpuUsage(since);
  return (user + system) / 1000;
}

/**
 * A reader that reads a name under the groups it has not read it under, in each form `formsOf`
 * gives a group, in runs, as the guard reads each group of a field on its own (sensitive.ts,
 * `asksByWords`), each run with a group that has the guard read all twice when one has. Past
 * `limit` units, or `ms` of the thread's work, it reads every field as the person's, and `over`
 * says so. `isShort` says which names the guard reads a bracket's words beside.
 */
export function readerOf(
  limit: number,
  ms: number,
  formsOf: (group: string) => readonly string[],
  isShort: (name: string) => boolean,
): Reading {
  const read = new Map<string, Set<string>>();
  const kept = new Map<string, readonly string[]>();
  const groupForms = (group: string): readonly string[] =>
    kept.get(group) ?? kept.set(group, formsOf(group)).get(group) ?? [group];
  const weights = new Map<string, number>();
  const weighed = (text: string): number =>
    weights.get(text) ?? weights.set(text, weightOf(text)).get(text) ?? 0;
  const since = process.threadCpuUsage();
  let spent = 0;
  const over = (): boolean => spent > limit || workedSince(since) > ms;
  const reader: Reader = (name, groups) => {
    const under = read.get(name) ?? new Set<string>();
    read.set(name, under);
    const fresh = [...new Set(["", ...groups.flatMap(groupForms)])];
    const unread = fresh.filter((group) => !under.has(group));
    // The time is read here too, as the work between two readings may be long, as a deep bracket's.
    if (unread.length === 0) return over();
    const own = weighed(name);
    const twice = unread.find((group) => ODD_MARKS.test(group));
    for (const run of runsOf(unread, (group) => weighed(group) + own)) {
      const texts = twice === undefined || run.includes(twice) ? run : [...run, twice];
      spent +=
        timesOf([name, ...texts]) * texts.reduce((sum, group) => sum + weighed(group) + own, CALL);
      if (over()) return true;
      if (isSensitive({ name, groups: texts.filter((group) => group !== "") })) return true;
    }
    for (const group of unread) under.add(group);
    return false;
  };
  const check = (field: FieldWords): boolean => {
    spent += timesOf([field.name]) * (CALL + weighed(field.name));
    return over() || isSensitive(field);
  };
  const shorts = new Map<string, boolean>();
  const short = (name: string): boolean =>
    shorts.get(name) ?? shorts.set(name, isShort(name)).get(name) ?? false;
  return { read: reader, check, over, short };
}

// The words of a search as the person changes them, each thing they look for on a line of its own.
import type { Wish } from "@applycalm/core/job-groups";
import { partsOf, withWishes } from "./wishes.ts";

/** What the person looks for now, one thing on each line. */
export const linesOf = (wishes: readonly Wish[]): string =>
  wishes
    .filter(({ on }) => on)
    .map(({ text }) => text)
    .join("\n");

/**
 * What `lines` ask for, or why it does not fit. A line the person left as it was stays one thing,
 * as "Berlin, Leipzig or remote" is, and a comma parts a new one as in the box of the start.
 */
export function wishesIn(
  lines: string,
  before: readonly Wish[],
): readonly string[] | "most" | "tooLong" {
  const kept = new Set(before.map(({ text }) => text));
  const parts = lines
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .flatMap((line) => (kept.has(line) ? [line] : partsOf(line)));
  return withWishes([], parts);
}

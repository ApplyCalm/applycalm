// What a hidden run keeps in files in place of showing it (test-run.ts): its notifications, and the
// addresses it would open in the browser.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { until } from "./until.ts";

/** What the hidden run's notifications said so far. */
export function told(userData: string): unknown[] {
  const file = join(userData, "notices.jsonl");
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.flatMap((line): unknown[] => (line === "" ? [] : [JSON.parse(line)]));
}

/** Resolves once the hidden run told of `count` things, with no fixed wait. */
export async function untilTold(userData: string, count: number): Promise<void> {
  await until(`word of ${count} things`, () => told(userData).length >= count || undefined);
}

/** The addresses the hidden run would have opened in the browser so far. */
export function linksOf(userData: string): readonly URL[] {
  const file = join(userData, "opened-links");
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.filter((line) => line !== "").map((line) => new URL(line));
}

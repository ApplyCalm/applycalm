// What a hidden run's notifications say, which it writes to a file and shows no one (test-run.ts).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { STEP_MS } from "./app.ts";

/** What the hidden run's notifications said so far. */
export function told(userData: string): unknown[] {
  const file = join(userData, "notices.jsonl");
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.flatMap((line): unknown[] => (line === "" ? [] : [JSON.parse(line)]));
}

/** Resolves once the hidden run told of `count` things, with no fixed wait. */
export async function untilTold(userData: string, count: number): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  while (told(userData).length < count) {
    if (Date.now() > deadline) throw new Error(`Never told of ${String(count)}`);
    await setImmediate();
  }
}

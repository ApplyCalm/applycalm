// The system's message boxes in a hidden run, which writes each one to a file and reads the pressed
// button from another (test-run.ts).
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { until } from "./until.ts";

/** What the open box of the app on `userData` says, or undefined while none is open. */
function boxSays(userData: string): string | undefined {
  const asked = join(userData, "box-asked");
  if (!existsSync(asked)) return undefined;
  try {
    return readFileSync(asked, "utf8") || undefined;
  } catch (error) {
    // The app closed the box between the two looks.
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** Waits for the box that says `message`, and presses its button at `place`, or the Return key. */
export async function pressInBox(
  userData: string,
  message: string,
  place: number | "return",
): Promise<void> {
  assert.equal(await until("box", () => boxSays(userData)), message);
  writeFileSync(join(userData, "box-answer"), String(place));
  // The next box can be open before this looks again.
  await until("end of the box", () => boxSays(userData) !== message || undefined);
}

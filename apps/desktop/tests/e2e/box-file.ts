// The system's message boxes in a hidden run, which writes each one to a file and reads the pressed
// button from another (test-run.ts).
import assert from "node:assert/strict";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { until } from "./until.ts";

/** What the file `name` of the app on `userData` holds, or undefined while there is none. */
export function heldIn(userData: string, name: string): string | undefined {
  try {
    return readFileSync(join(userData, name), "utf8") || undefined;
  } catch (error) {
    // There is none yet, or the app took it away. Windows refuses one that is being written or goes.
    const gone = process.platform === "win32" ? ["ENOENT", "EPERM", "EBUSY"] : ["ENOENT"];
    if (error instanceof Error && "code" in error && gone.includes(String(error.code)))
      return undefined;
    throw error;
  }
}

/** What the open box of the app on `userData` says, or undefined while none is open. */
export const boxSays = (userData: string) => heldIn(userData, "box-asked");

/** Presses the button at `place` of the open box, or the Return key. */
export function answerBox(userData: string, place: number | "return"): void {
  // The app may look while a file is still empty, and an empty answer is its first button.
  const written = join(userData, "box-answer-written");
  writeFileSync(written, String(place));
  renameSync(written, join(userData, "box-answer"));
}

/** Waits for the box that says `message`, and presses its button at `place`, or the Return key. */
export async function pressInBox(
  userData: string,
  message: string,
  place: number | "return",
): Promise<void> {
  assert.equal(await until("box", () => boxSays(userData)), message);
  answerBox(userData, place);
  // The next box can be open before this looks again.
  await until("end of the box", () => boxSays(userData) !== message || undefined);
}

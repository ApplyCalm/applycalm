// Writes what a test starts from, for the helpers of app.ts.
import { writeFileSync } from "node:fs";

/** Writes `text` to `file` unless a test wrote one there already. */
export function writeNew(file: string, text: string): void {
  try {
    writeFileSync(file, text, { flag: "wx" });
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
  }
}

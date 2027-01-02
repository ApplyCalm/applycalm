// The folders tests make in the computer's temp folder, for data that must stand outside the
// repository.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { removeTreeSync } from "@applycalm/core/private-file";
import { isHeld } from "../src/main/file-errors.ts";

/** Removes `folder`. Windows keeps it while a database in it is open, until its process has ended. */
export function removeFolder(folder: string): void {
  try {
    removeTreeSync(folder, 3);
  } catch (error) {
    if (process.platform !== "win32" || !isHeld(error)) throw error;
  }
}

/**
 * A new folder named after `name`. It is removed as the test that asks for it ends, or once the
 * file's tests have when no test runs yet.
 */
export function tempFolder(name: string): string {
  const folder = mkdtempSync(join(tmpdir(), `applycalm-${name}-`));
  after(() => removeFolder(folder));
  return folder;
}

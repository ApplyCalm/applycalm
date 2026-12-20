import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isMissing, isNotFolder, isRefused } from "./file-errors.ts";

/**
 * Whether `folder` takes a new file, found by writing one and removing it. `access` checks no
 * Windows folder rules (ACLs), so it can pass a folder that refuses every new file. A folder that
 * won't let the file go counts as one that takes none, and the file stays.
 */
export async function takesFiles(folder: string): Promise<boolean> {
  const check = join(folder, `.applycalm-check-${randomUUID()}`);
  try {
    await writeFile(check, "", { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (isRefused(error) || isMissing(error) || isNotFolder(error)) return false;
    throw error;
  }
  try {
    // Windows can hold a new file a moment while a scanner reads it. Only `recursive` retries.
    await rm(check, { force: true, recursive: true, maxRetries: 4 });
    return true;
  } catch (error) {
    if (isRefused(error)) return false;
    throw error;
  }
}

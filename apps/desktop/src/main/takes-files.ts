import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { isBusy, isMissing, isNotFolder, isRefused } from "./file-errors.ts";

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
  return await removeCheck(check);
}

/**
 * Removes the check file, and whether it went. `unlink` takes only a file, so a folder put in its
 * place keeps what it holds. Windows can hold a new file a moment while a scanner reads it.
 */
export async function removeCheck(file: string, tries = 4): Promise<boolean> {
  try {
    await unlink(file);
    return true;
  } catch (error) {
    if (!isRefused(error) && !isBusy(error)) throw error;
    if (tries === 0) return false;
  }
  await setTimeout(100);
  return await removeCheck(file, tries - 1);
}

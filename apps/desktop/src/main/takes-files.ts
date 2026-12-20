import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isFileError } from "./file-errors.ts";

/**
 * Whether `folder` takes a new file, found by writing one and removing it. `access` checks no
 * Windows folder rules (ACLs), so it can pass a folder that refuses every new file.
 */
export async function takesFiles(folder: string): Promise<boolean> {
  const check = join(folder, `.applycalm-check-${randomUUID()}`);
  try {
    await writeFile(check, "", { flag: "wx", mode: 0o600 });
    await rm(check);
    return true;
  } catch (error) {
    if (isFileError(error)) return false;
    throw error;
  }
}

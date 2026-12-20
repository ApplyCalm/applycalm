import { open } from "node:fs/promises";
import { join } from "node:path";
import type { CodexOverview } from "../shared/settings-info.ts";
import { isFolder, isLoop, isMissing, isRefused } from "./file-errors.ts";

/**
 * Whether Codex's sign-in file in `home` is there but this person can't open it to read and
 * change, as `sudo codex login` can leave it owned by root. Codex then says signed out, and fails
 * to save a new sign-in over it. Opening it, as Codex does, also meets the Windows folder rules
 * (ACLs) that `access` skips, and changes nothing in the file.
 */
export async function signInLocked(home: string): Promise<boolean> {
  try {
    const file = await open(join(home, "auth.json"), "r+");
    await file.close();
    return false;
  } catch (error) {
    if (isMissing(error)) return false;
    // Only these say the file itself is shut to this person, as the words in Settings tell them.
    if (isRefused(error) || isFolder(error) || isLoop(error)) return true;
    throw error;
  }
}

/** Codex's answer, naming its sign-in file when Codex said signed out at one it can't open. */
export async function lockedNamed(overview: CodexOverview, home: string): Promise<CodexOverview> {
  if (overview.state !== "signedOut" || !(await signInLocked(home))) return overview;
  return { ...overview, signInFileLocked: true };
}

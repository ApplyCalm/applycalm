import { open } from "node:fs/promises";
import { CodexSignedOut } from "@applycalm/harness-bridge/codex/probe";
import { join } from "node:path";
import type { CodexOverview } from "../shared/settings-info.ts";
import { isFolder, isLoop, isMissing, isRefused } from "./file-errors.ts";

/** Codex said signed out at the sign-in file it keeps in its folder, which it can't open. */
export class SignInLocked extends Error {}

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

/** `error`, or the locked file when it is Codex's sign-out at a sign-in file it reads in `home`. */
export async function lockedOut(error: unknown, home: string): Promise<unknown> {
  if (!(error instanceof CodexSignedOut) || !error.inFile) return error;
  try {
    return (await signInLocked(home)) ? new SignInLocked() : error;
  } catch {
    // The run ends on Codex's own sign-out, which its end names, as no end names this check's.
    return error;
  }
}

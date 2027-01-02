// Which file of an approved CV a form gets first, by the Word copy in its folder (ARCHITECTURE §12.4).
import { constants } from "node:fs";
import { lstat, open, readFile } from "node:fs/promises";
import { join } from "node:path";
import { MADE_DOCX, needsWordCopy, type WordCopy } from "@applycalm/core/approved-files";
import { cvDocx } from "@applycalm/resume-engine/docx";
import { Option, Schema } from "effect";
import { sameFile } from "./cv-approval.ts";
import { SAVED, SavedSchema } from "./cv-saved.ts";
import { isBusy, isFolder, isLoop, isMissing, isRefused } from "./file-errors.ts";

const readSaved = Schema.decodeUnknownOption(SavedSchema);

// A link's own folder is not the approval's, so what it leads to may change.
export const OWN_FILE =
  constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

/** Whether the file at `path`, and no link there, holds `bytes` and nothing else. */
async function holds(path: string, bytes: Uint8Array): Promise<boolean> {
  // Windows has no O_NOFOLLOW and would open what a link leads to, such as a pipe that never ends.
  if (!(await lstat(path)).isFile()) return false;
  const file = await open(path, OWN_FILE);
  try {
    const opened = await file.stat({ bigint: true });
    // Another program can put a link there between the look and the open.
    if (!opened.isFile() || !sameFile(path, opened)) return false;
    if (opened.size !== BigInt(bytes.byteLength)) return false;
    return (await file.readFile()).equals(bytes);
  } finally {
    await file.close();
  }
}

/**
 * When a form gets the Word copy in an application's folder `at`. It counts only as the copy of the
 * CV approved last, since a restored backup or another program may have put another file there. A
 * record that cannot be read proves no copy, and the approved PDF goes without it.
 */
export async function wordCopyIn(at: string): Promise<WordCopy> {
  try {
    const saved = readSaved(await readFile(join(at, SAVED), "utf8"));
    if (Option.isNone(saved)) return "none";
    const { printed } = saved.value;
    if (!(await holds(join(at, MADE_DOCX), cvDocx(printed)))) return "none";
    return needsWordCopy(printed.language) ? "first" : "last";
  } catch (error) {
    const unread = [isMissing, isLoop, isRefused, isBusy, isFolder];
    if (unread.some((is) => is(error))) return "none";
    throw error;
  }
}

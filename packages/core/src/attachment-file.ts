import { constants, lstatSync, mkdirSync, realpathSync, renameSync } from "node:fs";
import { type FileHandle, lstat, open, realpath } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { DOCUMENT_TEXT_MAX, PICTURE_BYTES_MAX } from "./picture-kind.ts";
import { isMissing, removeFilesSync } from "./private-file.ts";

/** `dir` and the shared attachments folder it is in, by their real places in `workspace`. */
function foldersOf(workspace: string, dir: string) {
  const root = realpathSync(workspace);
  return [dirname(dir), dir].map((path) => join(root, relative(workspace, path)));
}

function checkFolder(expected: string) {
  if (!lstatSync(expected).isDirectory() || realpathSync(expected) !== expected)
    throw new Error("Attachment folder is a link or special file");
}

/** Makes `dir` unless it is there, and answers whether it made it. */
export function prepareFolder(workspace: string, dir: string): boolean {
  let made = false;
  // Check each parent before creating its child, including the shared attachments folder.
  for (const folder of foldersOf(workspace, dir)) {
    made = mkdirSync(folder, { recursive: true }) !== undefined;
    checkFolder(folder);
  }
  return made;
}

/** Whether `dir` is there, checked as `prepareFolder` checks it. This makes no folder. */
export function folderThere(workspace: string, dir: string): boolean {
  try {
    foldersOf(workspace, dir).forEach(checkFolder);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

/** Files moved out of the way, which `restore` puts back and `remove` deletes. */
export interface SetAside {
  readonly restore: () => void;
  readonly remove: () => void;
}

const aside = (file: string) => `${file}.removed`;

/** Whether `file` is there. Only a file can be set aside, never a folder in its place. */
function isThere(file: string) {
  try {
    if (lstatSync(file).isDirectory()) throw new Error("A folder is in an attachment's place");
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

/**
 * Sets the `files` of `dir` that are there aside, all or none, and none when the folder leads
 * elsewhere. Their rows can still come back, which a deleted file could not.
 */
export function setAside(workspace: string, dir: string, files: readonly string[]): SetAside {
  const moved: string[] = [];
  const restore = () => moved.splice(0).forEach((file) => renameSync(aside(file), file));
  const remove = () => removeFilesSync(moved.splice(0).map(aside));
  if (!folderThere(workspace, dir)) return { restore, remove };
  try {
    for (const file of files.filter(isThere)) {
      renameSync(file, aside(file));
      moved.push(file);
    }
  } catch (error) {
    restore();
    throw error;
  }
  return { restore, remove };
}

async function bounded(file: FileHandle, size: number, limit: number) {
  if (size > limit) throw new Error("Invalid attachment length");
  // A final byte detects growth while the handle was open.
  const bytes = new Uint8Array(size + 1);
  let used = 0;
  while (used < bytes.length) {
    const { bytesRead } = await file.read(bytes, used, bytes.length - used, null);
    if (bytesRead === 0) break;
    used += bytesRead;
  }
  if (used !== size) throw new Error("Changed attachment length");
  return bytes.subarray(0, used);
}

// O_NOFOLLOW only covers the last component and is unavailable on Windows.
async function beforeOpen(expected: string) {
  const dir = dirname(expected);
  for (const parent of [dirname(dir), dir]) {
    if (!(await lstat(parent)).isDirectory() || (await realpath(parent)) !== parent)
      throw new Error("Attachment folder is a link or special file");
  }
  const seen = await lstat(expected);
  if (!seen.isFile() || seen.nlink !== 1 || (await realpath(expected)) !== expected)
    throw new Error("Attachment is a link or special file");
  return seen;
}

/** The bytes of a file two folders down in `workspace`, or null when it is gone. */
export async function storedBytes(workspace: string, path: string, limit: number) {
  try {
    const expected = join(await realpath(workspace), relative(workspace, path));
    const before = await beforeOpen(expected);
    const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
    const file = await open(expected, flags);
    try {
      // Check the handle we will read against the name in the workspace after opening it.
      const current = await file.stat();
      if (current.dev !== before.dev || current.ino !== before.ino)
        throw new Error("Attachment changed while opening");
      if (!current.isFile() || current.nlink !== 1 || (await realpath(expected)) !== expected)
        throw new Error("Attachment is a link or special file");
      const seen = await lstat(expected);
      if (!seen.isFile() || current.dev !== seen.dev || current.ino !== seen.ino)
        throw new Error("Attachment changed while opening");
      return await bounded(file, current.size, limit);
    } finally {
      await file.close();
    }
  } catch (error) {
    if (isMissing(error)) return null;
    if (error instanceof Error && "code" in error && error.code === "ELOOP")
      throw new Error("Attachment is a link", { cause: error });
    throw error;
  }
}

export const pictureBytes = (workspace: string, path: string) =>
  storedBytes(workspace, path, PICTURE_BYTES_MAX);

export async function documentText(workspace: string, path: string) {
  // A UTF-16 unit needs at most three UTF-8 bytes. Allow a BOM.
  const bytes = await storedBytes(workspace, path, DOCUMENT_TEXT_MAX * 3 + 3);
  if (bytes === null) return null;
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (!text.trim() || text.length > DOCUMENT_TEXT_MAX) throw new Error("Invalid document length");
  return text;
}

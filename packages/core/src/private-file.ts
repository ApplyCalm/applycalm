// Keeps personal-data files readable only by the person (0600 on Unix, Next 66 / Next 71).
import {
  closeSync,
  fchmodSync,
  fsyncSync,
  lstatSync,
  openSync,
  readdirSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { chmod, open, readdir } from "node:fs/promises";
import { join } from "node:path";

/** Owner read and write only, matching the error log's file mode. */
export const PRIVATE_FILE_MODE = 0o600;

/** Whether `error` says the file is not there. */
export const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/** The names in `dir`, or none when it is not there. */
export async function namesIn(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

const alreadyExists = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "EEXIST";

/**
 * Opens `file` for writing with mode 0600, tightens its open descriptor before writing any new
 * bytes (so an existing 0644 file never exposes new content), and optionally flushes to disk.
 */
export async function writePrivateFile(
  file: string,
  data: string | Uint8Array,
  options?: { readonly flush?: boolean },
): Promise<void> {
  const handle = await open(file, "w", PRIVATE_FILE_MODE);
  try {
    await handle.chmod(PRIVATE_FILE_MODE);
    await handle.writeFile(data);
    if (options?.flush === true) await handle.sync();
  } finally {
    await handle.close();
  }
}

/**
 * As `writePrivateFile`, without leaving the thread, for a write inside a store's transaction:
 * another connection of the process would meet the store held at any turn of the event loop.
 * With `flag` "wx" it makes `file` new, and fails on any file or link already there.
 */
export function writePrivateFileSync(
  file: string,
  data: Uint8Array,
  flag: "w" | "wx" = "w",
  opened?: () => void,
): void {
  const descriptor = openSync(file, flag, PRIVATE_FILE_MODE);
  try {
    // Register rollback only after exclusive creation, even if the write itself fails.
    opened?.();
    fchmodSync(descriptor, PRIVATE_FILE_MODE);
    writeFileSync(descriptor, data);
  } finally {
    closeSync(descriptor);
  }
}

/** Keeps the names in `dir` over a lost power. Windows opens no folder and keeps them by itself. */
export function syncFolder(dir: string): void {
  if (process.platform === "win32") return;
  const fd = openSync(dir, "r");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/**
 * Removes each of `files` that is there, without leaving the thread. It tries every one, so a
 * file that cannot go leaves none of the others behind, and then throws when any is left.
 */
export function removeFilesSync(files: readonly string[]): void {
  const failed: unknown[] = [];
  for (const file of files) {
    try {
      unlinkSync(file);
    } catch (error) {
      if (!isMissing(error)) failed.push(error);
    }
  }
  if (failed.length > 0) throw new AggregateError(failed, "Some files were not removed");
}

function removeTree(path: string): void {
  try {
    if (!lstatSync(path).isDirectory()) return unlinkSync(path);
    for (const name of readdirSync(path)) removeTree(join(path, name));
    rmdirSync(path);
  } catch (error) {
    // It is not there, or another program took it away first.
    if (!isMissing(error)) throw error;
  }
}

const RETRY_MS = 50;
const HELD = new Set<unknown>(["EBUSY", "EPERM", "EACCES", "ENOTEMPTY"]);
const isHeld = (error: unknown): boolean =>
  error instanceof Error && "code" in error && HELD.has(error.code);

/**
 * Removes `path` with all in it, when it is there, and of a link the link alone. Node's `rmSync`
 * deletes what is in the folder a Windows junction leads to. Windows also keeps the folder of a
 * program until that has ended, so one that is held is tried again `retries` times.
 */
export function removeTreeSync(path: string, retries = 0): void {
  try {
    removeTree(path);
  } catch (error) {
    if (retries === 0 || !isHeld(error)) throw error;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RETRY_MS);
    removeTreeSync(path, retries - 1);
  }
}

/**
 * Creates `file` with mode 0600 if missing, or tightens an existing file via path-based `chmod`
 * without opening or closing a descriptor on it (closing a descriptor on an open SQLite database
 * releases POSIX advisory locks held by other connections in the same process).
 */
export async function ensurePrivateFile(file: string): Promise<void> {
  try {
    const handle = await open(file, "wx", PRIVATE_FILE_MODE);
    try {
      await handle.chmod(PRIVATE_FILE_MODE);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (!alreadyExists(error)) throw error;
    await chmod(file, PRIVATE_FILE_MODE);
  }
}

/** Tightens each path in `files` to mode 0600, skipping paths that do not exist. */
export async function restrictExistingFiles(files: readonly string[]): Promise<void> {
  for (const file of files) {
    try {
      await chmod(file, PRIVATE_FILE_MODE);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }
}

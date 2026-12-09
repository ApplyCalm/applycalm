// Keeps personal-data files readable only by the person (0600 on Unix, Next 66 / Next 71).
import { chmod, open } from "node:fs/promises";

/** Owner read and write only, matching the error log's file mode. */
export const PRIVATE_FILE_MODE = 0o600;

/** Whether `error` says the file is not there. */
export const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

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

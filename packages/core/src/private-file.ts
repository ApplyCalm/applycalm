// Keeps personal-data files readable only by the person (0600 on Unix, Next 66 / Next 71).
import { chmod, open, writeFile } from "node:fs/promises";

/** Owner read and write only, matching the error log's file mode. */
export const PRIVATE_FILE_MODE = 0o600;

const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/**
 * Writes `data` to `file` with mode 0600, then applies chmod so a file an earlier build left
 * readable is also tightened.
 */
export async function writePrivateFile(
  file: string,
  data: string | Uint8Array,
  options?: { readonly flush?: boolean },
): Promise<void> {
  await writeFile(file, data, {
    mode: PRIVATE_FILE_MODE,
    ...(options?.flush === true ? { flush: true } : {}),
  });
  await chmod(file, PRIVATE_FILE_MODE);
}

/** Creates `file` with mode 0600 if missing, and tightens it to 0600 if it already exists. */
export async function ensurePrivateFile(file: string): Promise<void> {
  const handle = await open(file, "a", PRIVATE_FILE_MODE);
  await handle.close();
  await chmod(file, PRIVATE_FILE_MODE);
}

/** Tightens `file` to mode 0600. */
export async function restrictFile(file: string): Promise<void> {
  await chmod(file, PRIVATE_FILE_MODE);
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

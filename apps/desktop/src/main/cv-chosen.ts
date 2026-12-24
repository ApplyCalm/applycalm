// The files the person chose in the system's dialog. Each is read through one open handle, so it
// cannot change between the size check and the read, and the read stops one byte past the limit.
import { open } from "node:fs/promises";
import { basename } from "node:path";
import { CV_FILE_BYTES_MAX, type CvFileRow, HEAD_BYTES } from "../shared/import.ts";
import type { CvImport } from "./cv-files.ts";
import { isFileError } from "./file-errors.ts";

/** A chosen file, or for one past the size limit its size and first bytes. */
export type Chosen =
  | { readonly bytes: Uint8Array }
  | { readonly size: number; readonly head: Uint8Array };

/** Up to one byte past the limit of the open file, from its start, in a buffer of that size. */
async function readUpTo(file: Awaited<ReturnType<typeof open>>, most: number) {
  const buffer = new Uint8Array(most);
  let filled = 0;
  for (;;) {
    const { bytesRead } = await file.read(buffer, filled, most - filled, filled);
    filled += bytesRead;
    if (bytesRead === 0 || filled === most) return buffer.slice(0, filled);
  }
}

export async function readChosen(path: string): Promise<Chosen> {
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    if (size > CV_FILE_BYTES_MAX) return { size, head: await readUpTo(file, HEAD_BYTES) };
    const bytes = await readUpTo(file, CV_FILE_BYTES_MAX + 1);
    // The file grew after its size was read.
    if (bytes.byteLength > CV_FILE_BYTES_MAX)
      return { size: bytes.byteLength, head: bytes.subarray(0, HEAD_BYTES) };
    return { bytes };
  } finally {
    await file.close();
  }
}

async function addPath(run: CvImport, path: string): Promise<CvFileRow[]> {
  const name = basename(path);
  if (run.holds(name)) return run.addUnread(name, null);
  let chosen: Chosen;
  try {
    chosen = await readChosen(path);
  } catch (error) {
    if (!isFileError(error)) throw error;
    return run.addUnread(name, null);
  }
  if ("bytes" in chosen) return run.add([{ name, bytes: chosen.bytes }]);
  return run.addTooBig({ name, ...chosen });
}

/** Adds each chosen file in turn, and gives every file of the import. */
export async function addChosen(run: CvImport, paths: readonly string[]): Promise<CvFileRow[]> {
  let rows = run.list();
  for (const path of paths) rows = await addPath(run, path);
  return rows;
}

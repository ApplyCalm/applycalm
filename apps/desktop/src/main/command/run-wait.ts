// Two commands can run in separate processes before the app has ever opened a workspace.
import { createHash } from "node:crypto";
import { lstatSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { keepPrivate } from "../private-folder.ts";

export class UnsafeWaitPath extends Error {}

// Only an empty file of its own can be a lock left by an interrupted wait.
function waitFile(file: string) {
  const found = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  if (found && (!found.isFile() || found.nlink !== 1n || found.size !== 0n))
    throw new UnsafeWaitPath();
  return found;
}

// The files stay empty. An interrupted command would otherwise leave a rollback journal on disk.
const LOCK = "PRAGMA journal_mode = MEMORY; BEGIN IMMEDIATE";

// Opening a file while another process closes and removes it could leave two locks on different
// files with the same name. Only the two short changes to the folder need to take turns.
function inTurn<T>(folder: string, change: () => T): T {
  // The folder can have moved since the command handed the link to the app.
  if (!lstatSync(folder).isDirectory()) throw new UnsafeWaitPath();
  const index = join(folder, "index");
  waitFile(index);
  const turn = new DatabaseSync(index, { timeout: 5000 });
  try {
    turn.exec(LOCK);
    return change();
  } finally {
    turn.close();
  }
}

const SQLITE_BUSY = 5;

/** The lock belongs to the open connection. A file left by an interrupted command holds no lock. */
function take(file: string) {
  waitFile(file);
  const wait = new DatabaseSync(file);
  try {
    wait.exec(LOCK);
    const original = waitFile(file);
    if (!original) throw new UnsafeWaitPath();
    return { wait, original };
  } catch (error) {
    wait.close();
    if (error instanceof Error && "errcode" in error && error.errcode === SQLITE_BUSY)
      return undefined;
    throw error;
  }
}

/** Gives the caller the way to release its wait, or nothing if another command already waits. */
export function reserveWait(data: string, link: string): (() => void) | undefined {
  const folder = join(data, "command-waits");
  // keepPrivate sets permissions, which would also change the directory a link points to.
  if (lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink()) throw new UnsafeWaitPath();
  keepPrivate(folder);
  const file = join(folder, createHash("sha256").update(link).digest("hex"));
  const held = inTurn(folder, () => take(file));
  if (held === undefined) return undefined;
  const { wait, original } = held;
  return () => {
    try {
      inTurn(folder, () => {
        wait.close();
        const current = waitFile(file);
        if (current?.dev !== original.dev || current.ino !== original.ino)
          throw new UnsafeWaitPath();
        unlinkSync(file);
      });
    } finally {
      if (wait.isOpen) wait.close();
    }
  };
}

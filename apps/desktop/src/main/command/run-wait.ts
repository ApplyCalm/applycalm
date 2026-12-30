// Two commands can run in separate processes before the app has ever opened a workspace.
import { createHash } from "node:crypto";
import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { keepPrivate } from "../private-folder.ts";

// The files stay empty. An interrupted command would otherwise leave a rollback journal on disk.
const LOCK = "PRAGMA journal_mode = MEMORY; BEGIN IMMEDIATE";

// Opening a file while another process closes and removes it could leave two locks on different
// files with the same name. Only the two short changes to the folder need to take turns.
function inTurn<T>(folder: string, change: () => T): T {
  const turn = new DatabaseSync(join(folder, "index"), { timeout: 5000 });
  try {
    turn.exec(LOCK);
    return change();
  } finally {
    turn.close();
  }
}

const SQLITE_BUSY = 5;

/** The lock belongs to the open connection. A file left by an interrupted command holds no lock. */
function take(file: string): DatabaseSync | undefined {
  const wait = new DatabaseSync(file);
  try {
    wait.exec(LOCK);
    return wait;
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
  keepPrivate(folder);
  const file = join(folder, createHash("sha256").update(link).digest("hex"));
  const wait = inTurn(folder, () => take(file));
  if (wait === undefined) return undefined;
  return () => {
    try {
      inTurn(folder, () => {
        wait.close();
        unlinkSync(file);
      });
    } finally {
      if (wait.isOpen) wait.close();
    }
  };
}

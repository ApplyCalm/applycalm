// A folder that `access` calls writable but ApplyCalm can't use, as a Windows folder whose rules
// (ACLs) refuse new files. A Mac has no such rule, so this folder is append-only: it takes a new file
// but never lets one go, and ApplyCalm's check fails when it removes its file.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { after } from "node:test";

const flagged = new Set<string>();
// An append-only folder can't be removed, so one a failed test left flagged opens before the next run.
after(() => {
  for (const folder of flagged) openFolder(folder);
});

/** Makes `folder` append-only. */
export function appendOnlyFolder(folder: string): void {
  mkdirSync(folder, { mode: 0o700 });
  closeFolder(folder);
}

/** Makes `folder`, which is already there, append-only. */
export function closeFolder(folder: string): void {
  flagged.add(folder);
  execFileSync("chflags", ["uappnd", folder]);
}

/** Lets `folder` let files go again. */
export function openFolder(folder: string): void {
  execFileSync("chflags", ["nouappnd", folder]);
  flagged.delete(folder);
}

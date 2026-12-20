// A folder that takes no new file though `access` says it can be written, as a Windows folder whose
// rules (ACLs) refuse new files. On a Mac an append-only folder does the same.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { after } from "node:test";

const closed = new Set<string>();
// An append-only folder can't be removed, so one a failed test left closed opens before the next run.
after(() => {
  for (const folder of closed) openFolder(folder);
});

/** Makes `folder`, closed to new files. */
export function closedFolder(folder: string): void {
  mkdirSync(folder, { mode: 0o700 });
  closed.add(folder);
  execFileSync("chflags", ["uappnd", folder]);
}

/** Lets `folder` take new files again. */
export function openFolder(folder: string): void {
  execFileSync("chflags", ["nouappnd", folder]);
}

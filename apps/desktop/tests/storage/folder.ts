// The folder of one storage test file, in the build output that git ignores (AGENTS.md, rule 1).
import { existsSync, mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { removeFolder } from "../temp-folder.ts";

const storage = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "storage-tests");
const WINDOWS = process.platform === "win32";

/** Whether a process `pid` is there, also one of somebody else's, which refuses the question. */
function runs(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM";
  }
}

/** Removes what Windows kept of earlier runs, whose process is in the name of each folder. */
function sweep(): void {
  if (!WINDOWS || !existsSync(storage)) return;
  for (const name of readdirSync(storage)) {
    const pid = Number(/-(\d+)-[^-]+$/.exec(name)?.[1]);
    if (pid > 0 && !runs(pid)) removeFolder(join(storage, name));
  }
}

const made: string[] = [];
sweep();
process.once("exit", () => {
  for (const folder of made) removeFolder(folder);
});

/**
 * A new folder for the databases of the test file `name`. Each file has its own, since the files run
 * at once. It goes as the process ends, as a test may leave its workspace open until then.
 */
export function testFolder(name: string): string {
  mkdirSync(storage, { recursive: true });
  const folder = mkdtempSync(join(storage, `${name}-${String(process.pid)}-`));
  made.push(folder);
  return folder;
}

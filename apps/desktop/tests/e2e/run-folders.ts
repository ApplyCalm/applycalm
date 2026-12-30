import { lstatSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

function startRun(runs: string, pid: number): string {
  const home = join(runs, `run-${pid}`);
  if (mkdirSync(home, { recursive: true }) !== undefined) return home;
  if (!lstatSync(home).isDirectory()) throw new Error(`Expected a directory at ${home}`);
  // The runner collects only run-<pid>. Keep the previous failure and our own under that name.
  return mkdtempSync(join(home, "attempt-"));
}

export function runFolders(runs: string, pid: number) {
  let root: string | undefined;

  function freshFolder(name: string): string {
    if (name === "shots") {
      const shots = join(runs, name);
      rmSync(shots, { recursive: true, force: true });
      mkdirSync(shots, { recursive: true });
      return shots;
    }
    root ??= startRun(runs, pid);
    const first = join(root, name);
    let folder = first;
    // The closing pictures also take the folder's name, so keep each attempt distinct.
    for (let n = 2; lstatSync(folder, { throwIfNoEntry: false }) !== undefined; n += 1)
      folder = `${first}-${n}`;
    mkdirSync(folder);
    return folder;
  }

  function finish(code: number): void {
    if (code === 0 && root !== undefined)
      rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }

  return { freshFolder, finish };
}

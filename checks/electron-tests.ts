// Runs tests on Electron's Node for the suites that Bun cannot run, and says how a run was lost.
import { spawnSync } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { isAbsolute } from "node:path";

/** Runs `electron --test` with `args`. Answers its exit code, never 0 for a run that did not end. */
export function electronTests(electron: string, args: readonly string[]): number {
  // Bun 1.4.5 on Linux gives only exit 127 when the resolved path is missing or cannot run.
  if (isAbsolute(electron)) accessSync(electron, constants.X_OK);
  const { error, signal, status } = spawnSync(electron, ["--test", ...args], {
    stdio: "inherit",
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });
  if (error !== undefined) throw error;
  if (signal !== null)
    console.error(`${electron} was ended by ${signal}, so its tests are not over.`);
  return status ?? 1;
}

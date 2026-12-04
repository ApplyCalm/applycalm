// Runs the end-to-end tests on Electron's Node, as the owner chose on 2026-12-01, so they need
// no Node install. Build the test app first: bun apps/desktop/scripts/build.ts --test
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Selects e2e files matching `requested` (exact filename or stem), or all files when empty. */
export function selectE2eFiles(
  all: readonly string[],
  requested: readonly string[],
): readonly string[] {
  if (requested.length === 0) return all;
  const chosen: string[] = [];
  for (const raw of requested) {
    const target = basename(raw);
    const matches = all.filter(
      (name) =>
        name === target || name === `${target}.e2e.ts` || name.replace(/\.e2e\.ts$/, "") === target,
    );
    if (matches.length === 0) throw new Error(`No e2e test matches "${raw}".`);
    for (const match of matches) if (!chosen.includes(match)) chosen.push(match);
  }
  return chosen;
}

function main(): void {
  const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
  const electron: unknown = createRequire(join(desktop, "package.json"))("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const folder = join(desktop, "tests", "e2e");
  const all = readdirSync(folder)
    .filter((name) => name.endsWith(".e2e.ts"))
    .toSorted();
  const files = selectE2eFiles(all, process.argv.slice(2)).map((name) => join(folder, name));
  // Bound Electron concurrency to 4 so parallel suites do not starve CPU and trip timeouts.
  const result = spawnSync(electron, ["--test", "--test-concurrency=4", ...files], {
    stdio: "inherit",
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });
  process.exit(result.status ?? 1);
}

if (import.meta.main) main();

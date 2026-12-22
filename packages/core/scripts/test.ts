// Runs the storage tests on Electron's Node, as the owner chose on 2026-11-30. Under Bun on macOS
// the SQLite driver cannot open a file (spikes/storage-sqlite), so `bun test` leaves them out.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const core = join(dirname(fileURLToPath(import.meta.url)), "..");
const electron: unknown = createRequire(join(core, "package.json"))("electron");
if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
const folder = join(core, "tests");
// A migration's test sits in tests/migrations (rule 17). The databases in tests/runs hold none.
const files = readdirSync(folder, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".test.ts") && name.split(sep)[0] !== "runs")
  .map((name) => join(folder, name));
if (files.length === 0) throw new Error(`No storage tests in ${folder}`);
// checks/coverage.ts passes the flags that measure coverage.
const result = spawnSync(
  electron,
  ["--test", "--test-isolation=none", ...process.argv.slice(2), ...files],
  {
    stdio: "inherit",
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  },
);
process.exit(result.status ?? 1);

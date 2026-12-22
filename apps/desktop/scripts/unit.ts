// Runs the renderer's tests on Electron's Node, as the owner chose on 2026-12-01. Its ICU is the
// one the app ships with, and Bun's can write a date in another form, such as an Arabic weekday.
// The main process's storage tests run here too, since Bun cannot open the SQLite file.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const electron: unknown = createRequire(join(desktop, "package.json"))("electron");
if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
const files = ["renderer", "storage"].flatMap((part) => {
  const folder = join(desktop, "tests", part);
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".test.ts"))
    .map((name) => join(folder, name));
});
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

// Runs the end-to-end tests on Electron's Node, as the owner chose on 2026-12-01, so they need
// no Node install. Build the test app first: bun apps/desktop/scripts/build.ts --test
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const electron: unknown = createRequire(join(desktop, "package.json"))("electron");
if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
const folder = join(desktop, "tests", "e2e");
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".e2e.ts"))
  .map((name) => join(folder, name));
const result = spawnSync(electron, ["--test", ...files], {
  stdio: "inherit",
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
});
process.exit(result.status ?? 1);

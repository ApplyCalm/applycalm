// Runs the renderer's tests on Electron's Node, as the owner chose on 2026-12-01. Its ICU is the
// one the app ships with, and Bun's can write a date in another form, such as an Arabic weekday.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const electron: unknown = createRequire(join(desktop, "package.json"))("electron");
if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
const folder = join(desktop, "tests", "renderer");
const files = readdirSync(folder, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".test.ts"))
  .map((name) => join(folder, name));
const result = spawnSync(electron, ["--test", ...files], {
  stdio: "inherit",
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
});
process.exit(result.status ?? 1);

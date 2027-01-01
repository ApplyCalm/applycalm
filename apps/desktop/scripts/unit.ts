// Runs the renderer's tests on Electron's Node, as the owner chose on 2026-12-01. Its ICU is the
// one the app ships with, and Bun's can write a date in another form, such as an Arabic weekday.
// The main process's storage tests run here too, since Bun cannot open the SQLite file.
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { electronTests } from "../../../checks/electron-tests.ts";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const electron: unknown = createRequire(join(desktop, "package.json"))("electron");
if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
const files = ["renderer", "storage"].flatMap((part) => {
  const folder = join(desktop, "tests", part);
  return (
    readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".test.ts"))
      // Windows takes a command of 32,767 characters, which the whole paths would pass.
      .map((name) => relative(process.cwd(), join(folder, name)))
  );
});
// checks/coverage.ts passes the flags that measure coverage.
process.exit(
  electronTests(electron, ["--test-isolation=none", ...process.argv.slice(2), ...files]),
);

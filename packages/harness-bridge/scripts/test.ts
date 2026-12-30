// Runs the Codex client's tests on Electron's Node, the runtime that ships, as ENGINEERING §2 says
// for integration tests against recorded harness sessions. `bun test` leaves them out.
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { electronTests } from "../../../checks/electron-tests.ts";

const bridge = join(dirname(fileURLToPath(import.meta.url)), "..");
const electron: unknown = createRequire(join(bridge, "package.json"))("electron");
if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
const folder = join(bridge, "tests");
// The stand-in Codex home in tests/runs holds no test.
const files = readdirSync(folder, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".test.ts") && name.split(sep)[0] !== "runs")
  .map((name) => join(folder, name));
if (files.length === 0) throw new Error(`No Codex client tests in ${folder}`);
// A replay that waits for a message the client never sends fails here, and does not hang.
// checks/coverage.ts passes the flags that measure coverage.
process.exit(electronTests(electron, ["--test-timeout=10000", ...process.argv.slice(2), ...files]));

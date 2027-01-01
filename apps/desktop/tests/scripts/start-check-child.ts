import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { join } from "node:path";

const mode = process.argv[2];
if (mode === "0" || mode === "3") process.exit(Number(mode));
if (mode === "signal") process.stdin.resume();
else if (mode === "address") {
  process.stderr.write("DevTools listening on ws://127.0.0.1:9/dev");
  process.stdin.once("data", () => process.stderr.write("tools/browser/1\n"));
} else if (mode === "missing") {
  const { devTools } = await import("../../scripts/start-check.ts");
  await assert.rejects(devTools(spawn(join(import.meta.dirname, "absent-app"))), {
    code: "ENOENT",
  });
} else throw new Error("Unknown start check fixture");

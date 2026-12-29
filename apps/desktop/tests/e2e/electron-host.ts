// Runs a host script in Electron itself, as the tests run on Electron's Node.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { join } from "node:path";
import { atTestEnd } from "./at-test-end.ts";

const electron: unknown = createRequire(join(import.meta.dirname, "../../package.json"))(
  "electron",
);

/** Runs `script` with `words`, and fails with all it wrote as an error unless it ends with 0. */
export async function runsInElectron(script: string, ...words: string[]): Promise<void> {
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const { ELECTRON_RUN_AS_NODE: _asNode, ...env } = process.env;
  let child: ChildProcess | undefined;
  // A host that hangs ends with the test that ran past its time.
  atTestEnd(() => void child?.kill("SIGKILL"));
  const host = spawn(electron, [join(import.meta.dirname, script), ...words], {
    stdio: ["ignore", "ignore", "pipe"],
    env,
  });
  child = host;
  let errors = "";
  host.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
  // Unlike its exit, its close comes once the last word of an error is read.
  await once(host, "close");
  assert.equal(host.exitCode, 0, errors);
}

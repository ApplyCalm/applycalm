// Runs tab-host.ts, which holds a tab in an Electron of its own, never shown, and gives what it
// read, for the tests of the relay and the snapshot (snapshot.e2e.ts).
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { after } from "node:test";
import { readResult } from "./tab-result.ts";

// A host still running when the tests end, such as one that hung, is stopped with them.
const hosts = new Set<ChildProcess>();
after(() => {
  for (const host of hosts) host.kill("SIGKILL");
});

/** Runs tab-host.ts on `address`, and gives what it read. */
export async function readInHost(folder: string, address: string) {
  const electron: unknown = createRequire(import.meta.url)("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  const result = join(folder, "result.json");
  // The tests run on Electron's Node. The host runs as Electron itself.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key !== "ELECTRON_RUN_AS_NODE"),
  );
  const child = spawn(electron, [join(import.meta.dirname, "tab-host.ts")], {
    stdio: "inherit",
    env: {
      ...env,
      APPLYCALM_USER_DATA: join(folder, "user-data"),
      APPLYCALM_TAB_URL: address,
      APPLYCALM_RESULT: result,
    },
  });
  hosts.add(child);
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  hosts.delete(child);
  assert.equal(code, 0, "tab-host.ts failed");
  return readResult(JSON.parse(readFileSync(result, "utf8")));
}

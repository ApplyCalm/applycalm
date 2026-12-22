import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import { ended } from "../../scripts/start-check.ts";

const exitsWith = (code: number) =>
  spawn(process.execPath, ["-e", `process.exit(${code})`], { stdio: "ignore" });

void test(
  "an app that ended before the check listens is seen at once",
  { timeout: 20_000 },
  async () => {
    const child = exitsWith(3);
    await once(child, "exit");
    assert.equal(await ended(child), 3);
  },
);

void test(
  "an app that a signal ended before the check listens is seen too",
  { timeout: 20_000 },
  async () => {
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
      stdio: "ignore",
    });
    await once(child, "spawn");
    child.kill("SIGKILL");
    await once(child, "exit");
    assert.equal(await ended(child), null);
  },
);

void test("an app that ends later is waited for", { timeout: 20_000 }, async () => {
  assert.equal(await ended(exitsWith(0)), 0);
});

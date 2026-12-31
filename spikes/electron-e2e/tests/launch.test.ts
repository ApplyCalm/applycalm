import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { devToolsEndpoint, finishRun } from "../launch.ts";

function announce(t: TestContext) {
  const child = spawn(process.execPath, [join(import.meta.dirname, "announce.ts")], {
    stdio: ["pipe", "ignore", "pipe"],
  });
  t.after(async () => {
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, "exit");
    child.kill("SIGKILL");
    await exited;
  });
  return child;
}

await test("the startup address can split inside the browser ID", async (t) => {
  const child = announce(t);
  const result = devToolsEndpoint(child, 10_000);
  child.stderr.once("data", () => child.stdin.write("\n"));
  assert.equal(await result, "ws://127.0.0.1:9/devtools/browser/abc-123");
  const exited = once(child, "exit", { signal: AbortSignal.timeout(10_000) });
  child.stdin.end();
  await exited;
});

await test("an exit after a partial address still fails startup", async (t) => {
  const child = announce(t);
  const result = devToolsEndpoint(child, 10_000);
  child.stderr.once("data", () => child.stdin.end());
  await assert.rejects(result, /before DevTools opened/);
});

const other = "example.editor";

await test("a later focus violation fails the run and the child still exits", async (t) => {
  const child = announce(t);
  await once(child.stderr, "data", { signal: AbortSignal.timeout(10_000) });
  const fronts = [other, "com.applycalm.spike.e2e"];
  await assert.rejects(finishRun({ fronts, samplerErrors: [], child }), /came to the front/);
  assert.ok(child.exitCode !== null || child.signalCode !== null);
});

await test("a sampler error after a good sample still fails the run", async () => {
  await assert.rejects(
    finishRun({ fronts: [other], samplerErrors: ["sample failed"] }),
    /sample failed/,
  );
});

await test("the run needs at least one sample of another app", async () => {
  await assert.rejects(finishRun({ fronts: [], samplerErrors: [] }), /no sample/);
  await assert.doesNotReject(finishRun({ fronts: [other], samplerErrors: [] }));
});

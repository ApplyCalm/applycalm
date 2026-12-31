import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { AcpConnection } from "../acp.ts";

function connect(t: TestContext, mode: "exit" | "ready") {
  const cwd = mkdtempSync(join(tmpdir(), "applycalm-acp-exit-"));
  let connection: AcpConnection | undefined;
  t.after(async () => {
    const child = connection?.proc;
    try {
      if (child?.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, "exit");
      child.kill("SIGKILL");
      await exited;
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
  connection = new AcpConnection({
    command: process.execPath,
    args: [join(import.meta.dirname, "agent.ts"), mode],
    cwd,
    env: { ELECTRON_RUN_AS_NODE: "1" },
    wireLog: join(cwd, "wire.jsonl"),
    onRequest: () => Promise.reject(new Error("Unexpected request")),
    onNotification: () => assert.fail("Unexpected notification"),
  });
  return connection;
}

async function closeAfterExit(connection: AcpConnection) {
  // The child already exited. No later event can tell close to finish.
  const result = await Promise.race([connection.close().then(() => "closed"), nextTurn("waiting")]);
  assert.equal(result, "closed");
}

await test("the agent exits during initialize and the caller can still finish cleanup", async (t) => {
  const connection = connect(t, "exit");
  await assert.rejects(connection.request("initialize", {}, 10_000), /agent exited \(23\)/);
  await closeAfterExit(connection);
});

await test("closing a live connection waits for the child to read EOF", async (t) => {
  const connection = connect(t, "ready");
  assert.equal(await connection.request("initialize", {}, 10_000), "ready");
  await connection.close();
  assert.equal(connection.proc.exitCode, 0);
  assert.equal(connection.proc.signalCode, null);
  await closeAfterExit(connection);
});

await test("close also finishes after a signal stopped the child", async (t) => {
  const connection = connect(t, "ready");
  assert.equal(await connection.request("initialize", {}, 10_000), "ready");
  const pending = assert.rejects(
    connection.request("session/new", {}, 10_000),
    /agent exited \(SIGTERM\)/,
  );
  const exited = once(connection.proc, "exit", { signal: AbortSignal.timeout(10_000) });
  assert.equal(connection.proc.kill("SIGTERM"), true);
  await Promise.all([exited, pending]);
  assert.equal(connection.proc.signalCode, "SIGTERM");
  await closeAfterExit(connection);
});

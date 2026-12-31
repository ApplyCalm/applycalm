import assert from "node:assert/strict";
import { join } from "node:path";
import { AcpConnection } from "../acp.ts";
import { handshake, modelSession } from "../commands.ts";

const [, , command, failed] = process.argv;
assert.ok(command === "handshake" || command === "model");
assert.ok(failed);
const cwd = process.cwd();
const conn = new AcpConnection({
  command: process.execPath,
  args: [join(import.meta.dirname, "agent.ts"), "command", failed],
  cwd,
  env: { ELECTRON_RUN_AS_NODE: "1" },
  wireLog: join(cwd, "wire.jsonl"),
  onRequest: () => Promise.reject(new Error("Unexpected request")),
  onNotification: () => assert.fail("Unexpected notification"),
});

if (command === "handshake") {
  try {
    console.log(`connected=${await handshake(conn, cwd)}`);
  } finally {
    await conn.close();
  }
} else {
  console.log(JSON.stringify(await modelSession(conn, cwd)));
}
assert.equal(conn.proc.exitCode, 0);
console.log("closed");

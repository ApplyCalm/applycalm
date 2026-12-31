import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { callLog, processListing } from "../commands.ts";

function run(t: TestContext, command: "handshake" | "model", failure: string) {
  const script = join(import.meta.dirname, "sample-command.ts");
  const result = spawnSync(process.execPath, [script, command, failure], {
    cwd: testFolder(t),
    encoding: "utf8",
    env: { ELECTRON_RUN_AS_NODE: "1" },
    timeout: 10_000,
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  assert.match(result.stdout, /closed/, result.stderr);
  return result;
}

for (const failed of ["initialize", "session/new"]) {
  await test(`a rejected ${failed} fails the handshake`, (t) => {
    const result = run(t, "handshake", failed);
    assert.match(result.stderr, /sample refusal/);
    assert.match(result.stdout, /connected=false/);
    assert.equal(result.status, 1);
  });
}

for (const failed of ["initialize", "session/new", "session/prompt"]) {
  await test(`the partial model report identifies a failed ${failed}`, (t) => {
    const result = run(t, "model", failed);
    assert.match(result.stderr, /sample refusal/);
    assert.equal(result.stdout.includes(`"failedRequest":"${failed}"`), true);
    assert.equal(result.stdout.includes("sample refusal"), false);
    assert.equal(result.stdout.includes('"sessionDelete":{}'), failed === "session/prompt");
    assert.equal(result.status, 1);
  });
}

const commands: ("handshake" | "model")[] = ["handshake", "model"];
for (const command of commands) {
  await test(`${command} stops if the agent omits the initialization result`, (t) => {
    const result = run(t, command, "absent initialize");
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout, /sessionDelete|session\/new ->/);
    if (command === "handshake") assert.match(result.stdout, /connected=false/);
    else assert.match(result.stdout, /"failedRequest":"initialize"/);
  });
}

await test("the handshake shows a malformed session before reporting failure", (t) => {
  const result = run(t, "handshake", "missing session/new");
  assert.match(result.stdout, /session\/new -> \{\}/);
  assert.match(result.stdout, /connected=false/);
  assert.equal(result.status, 1);
});

await test("an absent deletion reply leaves the model result and reports cleanup failure", (t) => {
  const result = run(t, "model", "absent session/delete");
  assert.match(result.stdout, /"stopReason":"refusal"/);
  assert.match(result.stdout, /"sessionDelete":\{"error":/);
  assert.doesNotMatch(result.stdout, /failedRequest/);
  assert.equal(result.status, 1);
});

await test("an unknown stop reason is not a completed model answer", (t) => {
  const result = run(t, "model", "invalid stop reason");
  assert.match(result.stdout, /"failedRequest":"session\/prompt"/);
  assert.match(result.stdout, /"sessionDelete":\{\}/);
  assert.equal(result.status, 1);
});

await test("a successful handshake reports the session and returns success", (t) => {
  const result = run(t, "handshake", "none");
  assert.match(result.stdout, /session\/new ->/);
  assert.match(result.stdout, /connected=true/);
  assert.equal(result.status, 0);
});

await test("a failed deletion leaves the prompt result in the report", (t) => {
  const result = run(t, "model", "delete");
  assert.match(result.stdout, /"stopReason":"refusal"/);
  assert.match(result.stdout, /"sessionDelete":\{"error":"Error: -32001: cleanup failed \{\}"\}/);
  assert.doesNotMatch(result.stdout, /failedRequest/);
  assert.equal(result.status, 1);
});

for (const failed of ["initialize", "session/new", "session/prompt"]) {
  await test(`an empty ${failed} result leaves the run incomplete`, (t) => {
    const result = run(t, "model", "missing " + failed);
    assert.equal(result.stdout.includes(`"failedRequest":"${failed}"`), true);
    assert.equal(result.status, 1);
  });
}

await test("a completed refusal stays a result", (t) => {
  const result = run(t, "model", "none");
  assert.match(result.stdout, /"stopReason":"refusal"/);
  assert.match(result.stdout, /"sessionDelete":\{\}/);
  assert.doesNotMatch(result.stdout, /failedRequest/);
  assert.equal(result.status, 0);
});

await test("a failed cleanup does not replace the failed prompt", (t) => {
  const result = run(t, "model", "both");
  assert.match(result.stdout, /"failedRequest":"session\/prompt"/);
  assert.match(result.stdout, /"sessionDelete":\{"error":"Error: -32001: cleanup failed \{\}"\}/);
  assert.equal(result.status, 1);
});

await test("only a completed listing can say there were no matches", () => {
  assert.equal(processListing({ status: 0, signal: null, stdout: "123 sample\n" }), "123 sample");
  assert.equal(processListing({ status: 1, signal: null, stdout: "" }), "");
  assert.throws(() => processListing({ status: 2, signal: null, stdout: "" }), /status 2/);
  assert.throws(() => processListing({ status: null, signal: "SIGTERM", stdout: "" }), /SIGTERM/);
  const failure = { status: 3, signal: null, stdout: "", stderr: "process table unavailable\n" };
  assert.throws(() => processListing(failure), /status 3.*process table unavailable/);
  const error = new Error("could not start");
  assert.throws(() => processListing({ error, status: null, signal: null, stdout: "" }), error);
});

function testFolder(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-calls-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

await test("a missing or empty optional log has no calls", (t) => {
  const path = join(testFolder(t), "calls.log");
  assert.deepEqual(callLog(path), { mcpCalls: [] });
  writeFileSync(path, "");
  assert.deepEqual(callLog(path), { mcpCalls: [] });
  writeFileSync(path, "one\ntwo\n");
  assert.deepEqual(callLog(path), { mcpCalls: ["one", "two"] });
});

await test("an unreadable log and a missing logs folder are not empty evidence", (t) => {
  const path = join(testFolder(t), "calls.log");
  mkdirSync(path);
  assert.deepEqual(callLog(path), { mcpCalls: null, mcpCallsError: "EISDIR" });
  assert.deepEqual(callLog(join(path, "absent", "calls.log")), {
    mcpCalls: null,
    mcpCallsError: "ENOENT",
  });
});

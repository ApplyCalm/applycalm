import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { devTools, ended, windowOpened } from "../../scripts/start-check.ts";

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

void test("the DevTools address is taken once its line is whole", { timeout: 20_000 }, async () => {
  const print = "const w = (text) => process.stderr.write(text);";
  const inTwo = `${print} w("DevTools listening on ws://127.0.0.1:9/dev");
      process.stdin.once("data", () => w("tools/browser/1\\n"));`;
  const child = spawn(process.execPath, ["-e", inTwo], { stdio: ["pipe", "ignore", "pipe"] });
  try {
    const address = devTools(child);
    // The rest of the line comes only once the first part of it was read.
    child.stderr.once("data", () => child.stdin.write("on\n"));
    assert.equal(await address, "ws://127.0.0.1:9/devtools/browser/1");
  } finally {
    child.kill("SIGKILL");
  }
});

void test("a list of windows that never comes ends the wait", { timeout: 20_000 }, async () => {
  // It takes the call and begins an answer it never ends.
  const server = createServer((_request, answer) => {
    answer.writeHead(200, { "content-type": "application/json" });
    answer.write("[");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const at = server.address();
  if (at === null || typeof at === "string") throw new Error("The server has no port");
  try {
    const wait = windowOpened(`ws://127.0.0.1:${String(at.port)}/devtools/browser/1`, 300);
    await assert.rejects(wait, /opened no window in 300 ms/);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

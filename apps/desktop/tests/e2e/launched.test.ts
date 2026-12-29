import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { atTestEnd } from "./at-test-end.ts";
import { devToolsEndpoint, exitCode, pageAnnounced, pageLoading } from "./launched.ts";

const LONG_MS = 60_000;
const NOWHERE = "/nowhere/ApplyCalm";

const target = (method: string, type: string, url: string) =>
  JSON.stringify({ method, params: { targetInfo: { type, targetId: "24587F53", url } } });

// DevTools announces the window's page with no address, then its address once it loads the app's
// page. Playwright attached in between, under load, and then reported no page.
void test("the window's page counts once DevTools gives it an address, not when it is announced", () => {
  assert.equal(pageLoading(target("Target.targetCreated", "page", "")), false);
  assert.equal(pageLoading(target("Target.targetCreated", "page", "about:blank")), false);
  assert.equal(
    pageLoading(target("Target.targetInfoChanged", "page", "applycalm://app/index.html")),
    true,
  );
  assert.equal(
    pageLoading(target("Target.targetCreated", "page", "http://127.0.0.1:5199/index.html")),
    true,
  );
  assert.equal(
    pageLoading(target("Target.targetInfoChanged", "worker", "applycalm://app/index.html")),
    false,
  );
  assert.equal(pageLoading(JSON.stringify({ id: 1, result: {} })), false);
});

void test("the DevTools address is taken once its line is whole, though it comes in two pieces", async () => {
  const script = `
    printf 'DevTools listening on ws://127.0.0.1:9/dev' >&2
    read go
    printf 'tools/browser/24587F53\\n' >&2
    read go`;
  const child = spawn("/bin/sh", ["-c", script], { stdio: ["pipe", "ignore", "pipe"] });
  atTestEnd(() => void child.kill());
  const endpoint = devToolsEndpoint(child, LONG_MS);
  await once(child.stderr, "data");
  child.stdin.write("go\n");
  assert.equal(await endpoint, "ws://127.0.0.1:9/devtools/browser/24587F53");
  // What the app writes later is read, so that its pipe never fills, and nobody keeps it.
  assert.equal(child.stderr.listenerCount("data"), 0);
  assert.equal(child.stderr.isPaused(), false);
});

void test("an app that cannot start says so at once, in both ways a test waits for one", async () => {
  await assert.rejects(devToolsEndpoint(spawn(NOWHERE), LONG_MS), /ENOENT/);
  await assert.rejects(exitCode(spawn(NOWHERE), LONG_MS), /ENOENT/);
});

void test("the exit code of a copy of the app is the one it ended with", async () => {
  assert.equal(await exitCode(spawn("/bin/sh", ["-c", "exit 3"]), LONG_MS), 3);
});

void test("an app whose DevTools close in good order before its window opened says so at once", async () => {
  const server = createServer();
  atTestEnd(() => void server.close());
  server.on("upgrade", (request, socket) => {
    const key = `${String(request.headers["sec-websocket-key"])}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`;
    const accept = createHash("sha1").update(key).digest("base64");
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    // A close frame with the code of a normal end, 1000.
    socket.end(Buffer.from([0x88, 0x02, 0x03, 0xe8]));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address !== null && typeof address !== "string");
  await assert.rejects(
    pageAnnounced(`ws://127.0.0.1:${String(address.port)}/`, LONG_MS),
    /DevTools closed before its window opened/,
  );
});

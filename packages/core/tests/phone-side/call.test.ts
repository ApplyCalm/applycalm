import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer as createWebServer } from "node:http";
import { createServer } from "node:net";
import type { Duplex } from "node:stream";
import { test, type TestContext } from "node:test";
import type { FromComputer } from "../../src/phone-link/messages.ts";
import { type CallOver, ComputerCall } from "../../src/phone-side/call.ts";
import { QUIET_MS } from "../../src/phone-side/ways.ts";
import { TestClock } from "./test-clock.ts";
import { HERE, TestComputer, until } from "./test-computer.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";

const LIMIT = { timeout: 20_000 };
/** Private addresses of this machine where nobody listens. */
const NOBODY = ["127.0.0.3", "127.0.0.4"];

function calling(
  t: TestContext,
  computer: { hosts: readonly string[]; port: number; key: Uint8Array },
) {
  const clock = new TestClock();
  const heard: FromComputer[] = [];
  const opened: (string | undefined)[] = [];
  const over: CallOver[] = [];
  const own = nodeCrypto.newKeyPair();
  const call = new ComputerCall(
    { crypto: nodeCrypto, clock },
    { own, computer },
    {
      opened: (host) => opened.push(host),
      heard: (message) => heard.push(message),
      over: (why) => over.push(why),
    },
  );
  t.after(() => call.end());
  call.start();
  return { call, clock, heard, opened, over, own };
}

async function withComputer(
  t: TestContext,
  body: (computer: TestComputer) => Promise<void>,
): Promise<void> {
  const computer = new TestComputer();
  t.after(() => computer.close());
  await computer.open();
  await body(computer);
  assert.deepEqual(computer.faults, []);
}

void test("a cancelled wait makes no further checks", LIMIT, async () => {
  const stop = new AbortController();
  const waiting = until(() => {
    if (stop.signal.aborted) return true;
    stop.abort();
    return false;
  }, stop.signal);
  await assert.rejects(waiting, { name: "AbortError" });
});

void test("a call reaches the computer, and each side hears the other", LIMIT, (t) =>
  withComputer(t, async (computer) => {
    const phone = calling(t, { ...computer.place, key: computer.own.publicKey });
    const guest = await computer.guest(1, t.signal);
    assert.deepEqual(Buffer.from(guest.key), phone.own.publicKey);
    await guest.end.allow(computer.place);
    await until(() => phone.heard.length > 0, t.signal);
    assert.deepEqual(phone.heard, [{ type: "pair", state: "allowed", ...computer.place }]);
    assert.deepEqual(phone.opened, [HERE]);
    await phone.call.send({ type: "unwatch" });
    await until(() => guest.heard.length > 0, t.signal);
    phone.call.end();
    assert.deepEqual(phone.clock.waiting, []);
  }),
);

void test(
  "a computer that falls silent is lost, also while the person there is asked",
  LIMIT,
  (t) =>
    withComputer(t, async (computer) => {
      const phone = calling(t, { ...computer.place, key: computer.own.publicKey });
      const { end } = await computer.guest(1, t.signal);
      await until(() => phone.opened.length > 0, t.signal);
      const waits = () => phone.clock.waiting.map(({ ms }) => ms);
      assert.deepEqual(waits(), [QUIET_MS]);
      // It says the digits again while the person takes the time they need to press Allow.
      await end.answerPairing({ type: "pair", state: "waiting", digits: "042917" });
      await until(() => phone.heard.length === 1, t.signal);
      assert.deepEqual(waits(), [QUIET_MS]);
      await end.allow(computer.place);
      await until(() => phone.heard.length === 2, t.signal);
      assert.deepEqual(waits(), [QUIET_MS]);
      phone.clock.pass();
      assert.deepEqual(phone.over, ["lost"]);
    }),
);

void test("the phone says each number back at once, and hears nothing else of it", LIMIT, (t) =>
  withComputer(t, async (computer) => {
    const phone = calling(t, { ...computer.place, key: computer.own.publicKey });
    const guest = await computer.guest(1, t.signal);
    await guest.end.allow(computer.place);
    for (const number of [1, 2]) await guest.end.send({ type: "beat", number });
    await until(() => guest.heard.length === 2, t.signal);
    assert.deepEqual(guest.heard, [
      { type: "beat", number: 1 },
      { type: "beat", number: 2 },
    ]);
    assert.deepEqual(
      phone.heard.map(({ type }) => type),
      ["pair"],
    );
    phone.call.end();
  }),
);

void test("what the computer said last is heard although it closed right after", LIMIT, (t) =>
  withComputer(t, async (computer) => {
    const phone = calling(t, { ...computer.place, key: computer.own.publicKey });
    const { end } = await computer.guest(1, t.signal);
    await end.answerPairing({ type: "pair", state: "refused" });
    end.end();
    await until(() => phone.over.length > 0, t.signal);
    assert.deepEqual(phone.heard, [{ type: "pair", state: "refused" }]);
    assert.deepEqual(phone.over, ["lost"]);
  }),
);

void test("the next address is tried when one does not answer", LIMIT, (t) =>
  withComputer(t, async (computer) => {
    const hosts = [...NOBODY, HERE];
    const phone = calling(t, { hosts, port: computer.place.port, key: computer.own.publicKey });
    // An address may refuse at once or leave the phone waiting, as the system decides.
    const pass = setInterval(() => phone.clock.asked <= NOBODY.length && phone.clock.pass(), 50);
    t.after(() => clearInterval(pass));
    await computer.guest(1, t.signal);
    clearInterval(pass);
    await until(() => phone.opened.length > 0, t.signal);
    assert.deepEqual(phone.opened, [HERE]);
    phone.call.end();
  }),
);

void test(
  "a call that nobody takes says so, and calls no address outside private networks",
  LIMIT,
  (t) =>
    withComputer(t, async (computer) => {
      const { port } = computer.place;
      const key = computer.own.publicKey;
      computer.close();
      const refused = calling(t, { hosts: [HERE], port, key });
      await until(() => refused.over.length > 0, t.signal);
      assert.deepEqual(refused.over, ["unreachable"]);

      const outside = calling(t, { hosts: ["203.0.113.7", "::1"], port, key });
      assert.deepEqual(outside.over, ["unreachable"]);
      assert.deepEqual(outside.clock.waiting, []);
    }),
);

void test("a computer with another key is not the one the phone calls", LIMIT, (t) =>
  withComputer(t, async (computer) => {
    const other = nodeCrypto.newKeyPair();
    const phone = calling(t, { ...computer.place, key: other.publicKey });
    await until(() => phone.over.length > 0, t.signal);
    assert.deepEqual(phone.over, ["wrongComputer"]);
    assert.deepEqual(computer.guests, []);
  }),
);

void test(
  "a program that takes the call and never answers is left when its time is over",
  LIMIT,
  async (t) => {
    const silent = createServer((socket) => {
      t.after(() => {
        socket.destroy();
      });
    });
    t.after(() => {
      silent.close();
    });
    await new Promise<void>((resolve) => silent.listen(0, HERE, resolve));
    const address = silent.address();
    assert(address !== null && typeof address === "object");
    const { publicKey: key } = nodeCrypto.newKeyPair();
    const phone = calling(t, { hosts: [HERE], port: address.port, key });
    await until(() => phone.clock.waiting.length === 1, t.signal);
    phone.clock.pass();
    await until(() => phone.over.length > 0, t.signal);
    assert.deepEqual(phone.over, ["unreachable"]);
  },
);

void test("a call the phone ended says nothing more", LIMIT, (t) =>
  withComputer(t, async (computer) => {
    const phone = calling(t, { ...computer.place, key: computer.own.publicKey });
    const guest = await computer.guest(1, t.signal);
    phone.call.end();
    await guest.end.answerPairing({ type: "pair", state: "refused" });
    await until(() => guest.gone, t.signal);
    assert.deepEqual([phone.over, phone.heard, phone.clock.waiting], [[], [], []]);
  }),
);

/** A socket of Android's kind: hanging up while it still connects does nothing, so it opens later. */
class LateSocket extends WebSocket {
  static opens = 0;

  constructor(...how: ConstructorParameters<typeof WebSocket>) {
    super(...how);
    this.addEventListener("open", () => (LateSocket.opens += 1));
  }

  override close(): void {
    if (this.readyState !== WebSocket.CONNECTING) super.close();
  }
}

/** A server that takes a call only when the test says so. */
async function slowServer(t: TestContext) {
  const calls: { readonly take: () => void; gone: boolean }[] = [];
  const server = createWebServer();
  t.after(() => {
    server.close();
  });
  server.on("connection", (socket) => {
    t.after(() => {
      socket.destroy();
    });
  });
  server.on("upgrade", (request, socket: Duplex) => {
    const accept = createHash("sha1")
      .update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64");
    const answer = `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`;
    const call = { take: () => void socket.write(answer), gone: false };
    socket.on("data", () => (call.gone = true));
    calls.push(call);
  });
  await new Promise<void>((resolve) => server.listen(0, HERE, resolve));
  const address = server.address();
  assert(address !== null && typeof address === "object");
  return { calls, port: address.port };
}

void test(
  "an address that opens after the phone left it is hung up, and not met",
  LIMIT,
  async (t) => {
    t.mock.property(globalThis, "WebSocket", LateSocket);
    const server = await slowServer(t);
    const { publicKey: key } = nodeCrypto.newKeyPair();
    const phone = calling(t, { hosts: [HERE, HERE], port: server.port, key });
    await until(() => server.calls.length === 1, t.signal);
    phone.clock.pass();
    await until(() => server.calls.length === 2, t.signal);
    server.calls[0]?.take();
    await until(() => LateSocket.opens === 1, t.signal);
    phone.clock.pass();
    assert.deepEqual(phone.over, ["unreachable"]);
    await until(() => server.calls[0]?.gone, t.signal);
  },
);

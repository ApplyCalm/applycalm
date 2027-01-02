// Where phones connect, on real sockets of this computer's own loopback address. The clock alone
// is a stand-in. It runs on Electron's Node, as Bun has a WebSocket server of its own.
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { once } from "node:events";
import { get, type IncomingMessage } from "node:http";
import { connect, createServer, type Socket } from "node:net";
import { mock, test } from "node:test";
import { WebSocket } from "@effect/platform-node/NodeWS";
import {
  MOST_STRANGERS,
  MOST_SILENT,
  PhoneListener,
  STRANGER_MS,
} from "../../src/main/phone-listener.ts";
import type { Caller, Visit } from "../../src/main/phone-socket.ts";
import { inOrder, inTime } from "../scripted-phone.ts";

const HERE = "127.0.0.1";
type Event = "met" | "late" | "gone" | Uint8Array;

/** Runs `body` with a listener on a free port, whose visits do as `visit` says. */
async function listening(
  body: (at: { readonly port: number; readonly listener: PhoneListener }) => Promise<void>,
  meet: (caller: Caller) => Visit,
  failed: (error: unknown) => void = (error) => assert.fail(String(error)),
  here: string = HERE,
) {
  const listener = new PhoneListener({ meet, failed });
  try {
    let port = 0;
    do port = randomInt(20_000, 32_000);
    while ((await listener.listen([here], port)).hosts.length === 0);
    await body({ port, listener });
  } finally {
    listener.close();
  }
}

/** A visit that writes down all that happens to it. */
function noted() {
  const events = inOrder<Event>();
  const callers = inOrder<Caller>();
  const meet = (caller: Caller): Visit => {
    events.put("met");
    callers.put(caller);
    return {
      receive: async (frame) => events.put(frame),
      late: () => events.put("late"),
      gone: () => events.put("gone"),
    };
  };
  return { meet, next: events.next, caller: callers.next };
}

/** A phone's WebSocket answers by itself when it is asked for a sign of life. */
const phoneAt = (port: number, origin?: string, autoPong = true) =>
  new WebSocket(`ws://${HERE}:${port}`, { autoPong, ...(origin === undefined ? {} : { origin }) });

/** Ends as the socket closes, also after an error, which `once` would throw. */
function closing(socket: WebSocket | Socket): Promise<void> {
  socket.on("error", () => undefined);
  return new Promise((resolve) => socket.on("close", () => resolve()));
}

void test("a web page is refused, and a phone is met with no origin or with this server's", () => {
  const { meet, next } = noted();
  return listening(async ({ port }) => {
    for (const origin of [undefined, `http://${HERE}:${port}`]) {
      const phone = phoneAt(port, origin);
      await once(phone, "open");
      assert.equal(await next(), "met");
      phone.terminate();
      assert.equal(await next(), "gone");
    }
    for (const origin of ["https://jobs.example.com", "null", `http://${HERE}`, "file://"]) {
      const page = phoneAt(port, origin);
      page.on("error", () => undefined);
      const [, answer]: [unknown, IncomingMessage] = await new Promise((resolve) =>
        page.once("unexpected-response", (request, response) => resolve([request, response])),
      );
      assert.equal(answer.statusCode, 403, origin);
      page.terminate();
    }
    const [answer]: [IncomingMessage] = await new Promise((resolve) =>
      get({ host: HERE, port, path: "/" }, (response) => resolve([response])),
    );
    answer.resume();
    assert.equal(answer.statusCode, 426);
  }, meet);
});

void test("a phone is met at an IPv6 address, whose origin holds it in brackets", () => {
  const { meet, next } = noted();
  const met = async ({ port }: { readonly port: number }) => {
    const phone = new WebSocket(`ws://[::1]:${port}`, { origin: `http://[::1]:${port}` });
    await once(phone, "open");
    assert.equal(await next(), "met");
    phone.terminate();
    assert.equal(await next(), "gone");
  };
  return listening(met, meet, undefined, "::1");
});

void test("a phone is met with this computer's own address and port that it called", async () => {
  for (const host of [HERE, "::1"]) {
    const { meet, caller } = noted();
    const met = async ({ port }: { readonly port: number }) => {
      const phone = new WebSocket(`ws://${host === HERE ? host : `[${host}]`}:${port}`);
      await once(phone, "open");
      assert.deepEqual((await caller()).at, { host, port });
      phone.terminate();
    };
    await listening(met, meet, undefined, host);
  }
});

void test("the addresses are given in the order asked for, also one that came later", () => {
  const both = [HERE, "::1"];
  const later = async ({ port, listener }: { port: number; listener: PhoneListener }) => {
    assert.deepEqual((await listener.listen(both, port)).hosts, both);
    assert.deepEqual(listener.place, { hosts: both, port });
    assert.deepEqual((await listener.listen(["::1"], port)).hosts, ["::1"]);
    listener.close();
    assert.deepEqual(listener.place.hosts, []);
  };
  return listening(later, noted().meet, undefined, "::1");
});

void test("a phone that lost its network is cut off, as its socket alone would end much later", () => {
  const { promise: held, resolve } = Promise.withResolvers<void>();
  const heard = inOrder<number | "gone">();
  // One byte says what the phone is: 0 for the one whose message is still dealt with.
  const meet = ({ known }: Caller): Visit => {
    known();
    return {
      receive: async ([first = 0]) => {
        heard.put(first);
        if (first === 0) await held;
      },
      late: () => undefined,
      gone: () => heard.put("gone"),
    };
  };
  return listening(async ({ port, listener }) => {
    const [lost, busy, here] = [phoneAt(port, undefined, false), phoneAt(port), phoneAt(port)];
    await Promise.all([lost, busy, here].map((phone) => once(phone, "open")));
    busy.send(new Uint8Array([0]));
    assert.equal(await heard.next(), 0);
    for (let asked = 1; asked <= MOST_SILENT; asked += 1) {
      const asks = [lost, here].map((phone) => once(phone, "ping"));
      listener.asksPhones();
      await inTime(Promise.all(asks));
      // This comes after its answer, so the listener has both by then.
      here.send(new Uint8Array([asked]));
      assert.equal(await heard.next(), asked);
    }
    listener.asksPhones();
    assert.equal(await heard.next(), "gone");
    resolve();
    // Neither of the others went, or their "gone" would come first.
    for (const [phone, says] of [
      [busy, 8],
      [here, 9],
    ] as const) {
      phone.send(new Uint8Array([says]));
      assert.equal(await inTime(heard.next()), says);
    }
  }, meet);
});

void test("a caller has five seconds, unless it is known by then", async () => {
  const { meet, next, caller } = noted();
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    await listening(async ({ port }) => {
      const silent = connect(port, HERE);
      await once(silent, "connect");
      const stranger = phoneAt(port);
      await once(stranger, "open");
      await caller();
      const phone = phoneAt(port);
      await once(phone, "open");
      (await caller()).known();
      assert.deepEqual([await next(), await next()], ["met", "met"]);
      mock.timers.tick(STRANGER_MS - 1);
      phone.send(new Uint8Array([1]));
      assert.deepEqual(await next(), Buffer.from([1]));
      const silentGone = closing(silent);
      mock.timers.tick(1);
      await silentGone;
      assert.equal(await next(), "late");
      phone.send(new Uint8Array([2]));
      assert.deepEqual(await next(), Buffer.from([2]));
    }, meet);
  } finally {
    mock.timers.reset();
  }
});

void test("callers that never say who they are push each other out, never a known phone", async () => {
  const { meet, caller } = noted();
  // Their five seconds never pass here, so only the newer callers can end the oldest.
  mock.timers.enable({ apis: ["setTimeout"] });
  await listening(async ({ port }) => {
    const known = phoneAt(port);
    await once(known, "open");
    (await caller()).known();
    const first = connect(port, HERE);
    const firstGone = closing(first);
    await once(first, "connect");
    const others: Socket[] = [];
    for (let count = 0; count < MOST_STRANGERS; count += 1) {
      const other = connect(port, HERE);
      await once(other, "connect");
      others.push(other);
    }
    await firstGone;
    assert.equal(known.readyState, WebSocket.OPEN);
    for (const other of others) other.destroy();
  }, meet).finally(() => mock.timers.reset());
});

void test("messages wait on the phone's side while the one before is dealt with", () => {
  const held = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const taken: number[] = [];
  let echoes = 0;
  const meet = ({ wire }: Caller): Visit => ({
    receive: async (frame) => {
      if (frame.length === 1) {
        echoes += 1;
        wire.send(frame);
        return;
      }
      taken.push(frame[0] ?? -1);
      started.resolve();
      await held.promise;
    },
    late: () => undefined,
    gone: () => undefined,
  });
  return listening(async ({ port }) => {
    const [phone, other] = [phoneAt(port), phoneAt(port)];
    await Promise.all([once(phone, "open"), once(other, "open")]);
    for (let count = 0; count < 100; count += 1) phone.send(new Uint8Array(60_000).fill(count));
    await started.promise;
    // Each answer to the other phone is a turn in which the first one's messages could come in.
    for (let turn = 0; turn < 50; turn += 1) {
      other.send(new Uint8Array(1));
      await once(other, "message");
    }
    assert.equal(echoes, 50);
    assert.ok(taken.length < 5, `${taken.length} messages were taken in`);
    held.resolve();
    const done = closing(phone);
    phone.close();
    await done;
    assert.deepEqual(
      taken,
      Array.from({ length: 100 }, (_, count) => count),
    );
  }, meet);
});

const FAULTY: Visit = {
  receive: () => Promise.reject(new Error("A fault of the app's own")),
  late: () => undefined,
  gone: () => undefined,
};

void test("text, a message that is too long and a fault each end the connection", async () => {
  const faults: unknown[] = [];
  await listening(
    async ({ port }) => {
      for (const message of ["hello", new Uint8Array(65_536), new Uint8Array(8)]) {
        const phone = phoneAt(port);
        await once(phone, "open");
        const gone = closing(phone);
        phone.send(message);
        await gone;
      }
    },
    () => FAULTY,
    (error) => faults.push(error),
  );
  assert.equal(faults.length, 1);
});

void test("a taken port is said so, and an address that goes takes its connections along", () => {
  const { meet, next } = noted();
  return listening(async ({ port, listener }) => {
    const phone = phoneAt(port);
    await once(phone, "open");
    assert.equal(await next(), "met");
    assert.deepEqual(await listener.listen([HERE], port), { hosts: [HERE], taken: [] });
    const gone = closing(phone);
    assert.deepEqual(await listener.listen([], port), { hosts: [], taken: [] });
    await gone;
    assert.equal(await next(), "gone");
    const another = createServer();
    another.listen(0, HERE);
    await once(another, "listening");
    const at = another.address();
    assert.ok(typeof at === "object" && at !== null);
    assert.deepEqual(await listener.listen([HERE], at.port), { hosts: [], taken: [HERE] });
    another.close();
    // On another port, the server on the first one ends.
    await listener.listen([HERE], port);
    let free = port + 1;
    while ((await listener.listen([HERE], free)).hosts.length === 0) free += 1;
    const old = phoneAt(port);
    await closing(old);
    // Nobody has this address, which is kept for documents (RFC 5737).
    assert.deepEqual(await listener.listen(["192.0.2.1"], free), { hosts: [], taken: [] });
  }, meet);
});

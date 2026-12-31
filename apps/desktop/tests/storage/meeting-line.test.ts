// How this computer waits at ApplyCalm's own server for one phone, over real sockets. The server is
// a stand-in and the clock is held.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mock, test } from "node:test";
import { MEET_CLOSED, MEET_PATHS } from "@applycalm/server-contract/meeting";
import { WebSocket } from "@effect/platform-node/NodeWS";
import { Redacted } from "effect";
import { MeetingLine, MEETS_MS, SILENT_MS } from "../../src/main/meeting-line.ts";
import type { Caller, Visit } from "../../src/main/phone-socket.ts";
import { type MeetingPlace, meetingPlace, type Waiting } from "../meeting-place.ts";
import { inOrder, inTime } from "../scripted-phone.ts";

/** The longest first wait before another try, and past the longest of all. */
const [SOON, LONG] = [3000, 8 * 60_000];
const KEY = Redacted.make("k".repeat(43));

interface At {
  readonly place: MeetingPlace;
  readonly line: MeetingLine;
  /** How it stood, each time it said that this changed. */
  readonly stood: MeetingLine["state"][];
  /** What comes to the line: a caller, a message or the end of one. */
  readonly met: () => Promise<"gone" | Uint8Array | Caller>;
  readonly later: (ms: number) => void;
  /** Does what ends the wait, and answers how long this computer waits before it comes again. */
  readonly waitAfter: (ends: () => void) => Promise<number>;
}

/** The waits the `ws` package and the phone's five seconds set, which are not the line's own. */
const OTHERS: ReadonlySet<unknown> = new Set([MEETS_MS, 30_000]);

/** The phones whose sockets are not closed yet. */
const open = new Set<WebSocket>();

const failed = (error: unknown) => assert.fail(String(error));

async function waiting(body: (at: At) => Promise<void>): Promise<void> {
  const place = await meetingPlace();
  // For this test alone, as the files of a run can share one process.
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const set = mock.method(globalThis, "setTimeout");
  const waits = () =>
    set.mock.calls.flatMap(({ arguments: [, ms] }) =>
      typeof ms === "number" && !OTHERS.has(ms) ? ms : [],
    );
  const waitAfter = async (ends: () => void): Promise<number> => {
    const sofar = waits().length;
    ends();
    for (;;) {
      const wait = waits()[sofar];
      if (wait !== undefined) return wait;
      await inTime(seen());
    }
  };
  const met = inOrder<"gone" | Uint8Array | Caller>();
  const meet = (caller: Caller): Visit => {
    met.put(caller);
    return {
      receive: async (frame) => met.put(frame),
      late: () => undefined,
      gone: () => met.put("gone"),
    };
  };
  const server = { address: place.address, version: "1.2.3" };
  const stood: At["stood"] = [];
  const changed = () => stood.push(line.state);
  const line = new MeetingLine({ server, key: KEY, meet, failed, changed });
  try {
    await body({
      place,
      line,
      stood,
      met: met.next,
      later: (ms) => mock.timers.tick(ms),
      waitAfter,
    });
  } finally {
    line.close();
    await place.close();
    // The `ws` package clears a timer as a socket closes, and on the next test's clock that would
    // take one of its timers.
    while (open.size > 0) await seen();
    await seen();
    set.mock.restore();
    mock.timers.reset();
  }
}

const ended = (socket: WebSocket) =>
  inTime(new Promise((resolve) => socket.once("close", resolve)));

/** Asks this computer for a sign of life, which it gives once its side is open too. */
async function asks({ socket }: Waiting): Promise<void> {
  const answered = once(socket, "pong");
  socket.ping();
  await inTime(answered);
}

/** Lets the sockets of this process hear of what the other end did. */
const seen = () => new Promise<void>((resolve) => setImmediate(() => setImmediate(resolve)));

async function comes(place: MeetingPlace, forPhone: string): Promise<WebSocket> {
  const phone = new WebSocket(`${place.address.replace("http", "ws")}${MEET_PATHS.phone}`, {
    headers: { authorization: `Bearer ${forPhone}` },
  });
  phone.on("error", () => undefined);
  open.add(phone);
  phone.on("close", () => open.delete(phone));
  await once(phone, "open");
  return phone;
}

/** Lets a computer that came back just now be seen, as one more caller is through after it. */
async function settled(place: MeetingPlace): Promise<void> {
  const last = await comes(place, "nobody");
  await ended(last);
}

const isCaller = (what: "gone" | Uint8Array | Caller): Caller => {
  assert.ok(what !== "gone" && !(what instanceof Uint8Array));
  return what;
};

void test("the phone is met at its first message, and the next socket waits once it is known", () =>
  waiting(async ({ place, met }) => {
    const { forPhone } = await place.computer();
    const phone = await comes(place, forPhone);
    phone.send(Uint8Array.of(7));
    const caller = isCaller(await met());
    assert.deepEqual(await met(), Buffer.from([7]));
    assert.equal(place.waiting(), 0);
    caller.known();
    assert.equal((await place.computer()).forPhone, forPhone);
    caller.wire.send(Uint8Array.of(8));
    const [answer] = await once(phone, "message");
    assert.deepEqual(answer, Buffer.from([8]));
    phone.close();
    assert.equal(await met(), "gone");
    assert.equal(place.waiting(), 1);
  }));

void test("a phone that is not known in time is cut off, and another one can come after a wait", () =>
  waiting(async ({ place, met, later }) => {
    const { forPhone } = await place.computer();
    const phone = await comes(place, forPhone);
    phone.send(Uint8Array.of(7));
    isCaller(await met());
    await met();
    const end = ended(phone);
    later(MEETS_MS);
    await end;
    assert.equal(await met(), "gone");
    assert.equal(place.waiting(), 0);
    later(SOON);
    await place.computer();
  }));

void test("each try waits about twice as long as the one before, up to some minutes", () =>
  waiting(async ({ place, later, waitAfter }) => {
    for (let tries = 0; tries < 12; tries += 1) {
      const { socket } = await place.computer();
      const wait = await waitAfter(() => socket.close());
      const about = Math.min(2000 * 2 ** tries, 300_000);
      assert.ok(wait >= about / 2 && wait <= about * 1.5, `${wait} ms after try ${tries}`);
      later(wait);
    }
    await place.computer();
  }));

void test("a phone that comes and is not let in leaves the next wait a short one, each time", () =>
  waiting(async ({ place, met, later, waitAfter }) => {
    for (let visits = 0; visits < 6; visits += 1) {
      const { forPhone } = await place.computer();
      const phone = await comes(place, forPhone);
      phone.send(Uint8Array.of(7));
      isCaller(await met());
      await met();
      const wait = await waitAfter(() => later(MEETS_MS));
      assert.equal(await met(), "gone");
      assert.ok(wait <= SOON, `${wait} ms after visit ${visits}`);
      later(wait);
    }
  }));

void test("so does one that leaves before it says a word", () =>
  waiting(async ({ place, later, waitAfter }) => {
    for (let visits = 0; visits < 6; visits += 1) {
      const { forPhone } = await place.computer();
      const phone = await comes(place, forPhone);
      const wait = await waitAfter(() => phone.close());
      assert.ok(wait <= SOON, `${wait} ms after visit ${visits}`);
      later(wait);
    }
  }));

void test("a socket that held for a while makes the next wait a short one", () =>
  waiting(async ({ place, later, waitAfter }) => {
    for (let tries = 0; tries < 6; tries += 1) {
      const { socket } = await place.computer();
      later(await waitAfter(() => socket.close()));
    }
    const held = await place.computer();
    await asks(held);
    assert.ok((await waitAfter(() => held.socket.close())) <= SOON);
  }));

void test("a computer whose place another one took comes back after ten minutes", () =>
  waiting(async ({ place, later, waitAfter }) => {
    const { socket } = await place.computer();
    const wait = await waitAfter(() => socket.close(MEET_CLOSED.replaced));
    assert.equal(wait, 10 * 60_000);
    later(wait);
    await place.computer();
  }));

void test("an app too old for the server does not come again", () =>
  waiting(async ({ place, line, later }) => {
    const { socket } = await place.computer();
    const end = ended(socket);
    socket.close(MEET_CLOSED.tooOld);
    await end;
    await seen();
    later(24 * 60 * 60_000);
    line.hurry();
    line.look();
    await settled(place);
    assert.equal(place.waiting(), 0);
  }));

void test("it tells when it waits, when another computer has its place and when no server answers", () =>
  waiting(async ({ place, line, stood, later, waitAfter }) => {
    assert.equal(line.state, "calling");
    const first = await place.computer();
    await asks(first);
    later(await waitAfter(() => first.socket.close(MEET_CLOSED.replaced)));
    const second = await place.computer();
    await asks(second);
    // A socket that drops is no trouble yet, as the next one can open in a moment.
    const wait = await waitAfter(() => second.socket.terminate());
    assert.deepEqual(stood, ["waits", "replaced", "waits", "calling"]);
    await place.close();
    const again = await waitAfter(() => later(wait));
    await waitAfter(() => later(again));
    assert.deepEqual(stood.slice(4), ["away"], "It is said once, however often it is tried");
  }));

void test("a server that is full takes nobody, though it opens a socket before it says so", () =>
  waiting(async ({ place, stood, waitAfter }) => {
    const { socket } = await place.computer();
    // WebSocket's own code for "try again later".
    await waitAfter(() => socket.close(1013));
    assert.deepEqual(stood, ["waits", "away"]);
  }));

void test("it tells when the app is too old for the server", () =>
  waiting(async ({ place, line, stood }) => {
    const { socket } = await place.computer();
    const end = ended(socket);
    socket.close(MEET_CLOSED.tooOld);
    await end;
    await seen();
    assert.equal(stood.at(-1), "outdated");
    assert.equal(line.state, "outdated");
  }));

void test("a server that says nothing for a while, as after a sleep, is called again", () =>
  waiting(async ({ place, line, later, waitAfter }) => {
    const first = await place.computer();
    await asks(first);
    later(SILENT_MS);
    line.look();
    await seen();
    assert.equal(first.socket.readyState, WebSocket.OPEN);
    later(1);
    later(await waitAfter(() => line.look()));
    await place.computer();
  }));

void test("another network makes the next try come at once", () =>
  waiting(async ({ place, line, waitAfter }) => {
    const first = await place.computer();
    await waitAfter(() => first.socket.close());
    line.hurry();
    await place.computer();
  }));

void test("on another network a socket that waits is replaced, as it can be dead there", () =>
  waiting(async ({ place, line }) => {
    const first = await place.computer();
    const end = ended(first.socket);
    line.hurry();
    const next = await place.computer();
    await end;
    assert.equal(next.socket.readyState, WebSocket.OPEN);
    assert.equal(place.waiting(), 1);
  }));

void test("a phone that is just coming is not cut off for another network", () =>
  waiting(async ({ place, line, met }) => {
    const { forPhone } = await place.computer();
    const phone = await comes(place, forPhone);
    phone.send(Uint8Array.of(7));
    const caller = isCaller(await met());
    line.hurry();
    await settled(place);
    assert.equal(phone.readyState, WebSocket.OPEN);
    assert.equal(place.waiting(), 0);
    caller.known();
    await place.computer();
  }));

void test("with a new key the old one opens nothing, and the phone that is here stays", () =>
  waiting(async ({ place, line, met }) => {
    const { forPhone } = await place.computer();
    const phone = await comes(place, forPhone);
    phone.send(Uint8Array.of(7));
    isCaller(await met()).known();
    await met();
    const old = await place.computer();
    const end = ended(old.socket);
    line.use(Redacted.make("n".repeat(43)));
    const fresh = await place.computer();
    await end;
    assert.notEqual(fresh.forPhone, forPhone);
    assert.equal(place.waiting(), 1);
    phone.send(Uint8Array.of(8));
    assert.deepEqual(await met(), Buffer.from([8]));
  }));

void test("a key that comes while a phone is coming is for the next socket", () =>
  waiting(async ({ place, line, met }) => {
    const { forPhone } = await place.computer();
    const phone = await comes(place, forPhone);
    phone.send(Uint8Array.of(7));
    const caller = isCaller(await met());
    line.use(Redacted.make("n".repeat(43)));
    await settled(place);
    assert.equal(place.waiting(), 0);
    caller.known();
    assert.notEqual((await place.computer()).forPhone, forPhone);
  }));

void test("closed, it cuts off the phone too and comes no more", () =>
  waiting(async ({ place, line, met, later }) => {
    const { forPhone } = await place.computer();
    const phone = await comes(place, forPhone);
    phone.send(Uint8Array.of(7));
    isCaller(await met()).known();
    await met();
    const next = await place.computer();
    const ends = Promise.all([ended(phone), ended(next.socket)]);
    line.close();
    await ends;
    assert.equal(await met(), "gone");
    later(LONG);
    line.hurry();
    await settled(place);
    assert.equal(place.waiting(), 0);
  }));

// An app that stays connected for days, as on a second computer. While it has the computer through
// ApplyCalm's own server it looks for the direct way again, and it calls one that is gone less often.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { test } from "node:test";
import type { MeetingPlace } from "../../../../apps/desktop/tests/meeting-place.ts";
import type { Stays } from "../../src/phone-side/pace.ts";
import { ANSWER_MS, type CallSocket, type Dials } from "../../src/phone-side/ways.ts";
import {
  callsOf,
  callTo,
  connection,
  type Here,
  here,
  LIMIT,
  nextCall,
  paired,
} from "./phone-here.ts";
import { newKey, saysKept, throughServer, withServer } from "./server-here.ts";
import { type Guest, HERE, TestComputer, until } from "./test-computer.ts";

const STAYS: Stays = { lookMs: 180_000, restAfterMs: 300_000, restMs: 300_000 };
const WATCH = { type: "watch", tab: 3, width: 900, height: 700 } as const;

/** Whether it calls an address beside the open connection. */
const looks = ({ clock }: Here) => clock.waiting.some(({ ms }) => ms === ANSWER_MS);

/** Waits until the app heard all that `guest` was told, which it takes in order. */
async function hearsAll({ end, heard }: Guest): Promise<void> {
  const before = heard.length;
  await end.send({ type: "beat", number: 7 });
  await until(() => heard.slice(before).some(({ type }) => type === "beat"));
}

/** The computer left the network of both, and the app has it through the server. */
async function away(at: Here, place: MeetingPlace): Promise<Guest> {
  const { link, computer, clock } = at;
  const home = await paired(at);
  const key = newKey();
  computer.waitsAt(place.address, key.computer);
  await place.computer();
  await home.end.allow({ ...computer.place, meet: key.phone });
  await saysKept(home, key.phone);
  computer.leaveHome();
  await nextCall(clock);
  const out = await computer.guest(2);
  await out.end.allow({ hosts: ["::1"], port: computer.place.port, meet: key.phone });
  await connection(link, "open");
  // It looked at the address it heard just now, where nobody is.
  await until(() => computer.calls === 2 && !looks(at));
  assert.equal(throughServer(at), true);
  return out;
}

const urlOf = ({ hosts: [host], port }: { readonly hosts: readonly string[]; port: number }) =>
  `ws://${host}:${port}`;

/** `socket`, which says that it is open as soon as it is asked. */
const openAlready = (socket: WebSocket): CallSocket => ({
  binaryType: "arraybuffer",
  send: (frame) => socket.send(frame),
  close: () => socket.close(),
  addEventListener: (type: "open" | "message" | "close", hears: (event: never) => void) => {
    socket.binaryType = "arraybuffer";
    if (type === "open") Reflect.apply(hears, undefined, []);
    else socket.addEventListener(type, (event) => void Reflect.apply(hears, undefined, [event]));
  },
});

const looksAgain = ({ clock }: Here) => clock.pass(STAYS.lookMs);
/** Waits until the app is connected at the computer's own address. */
async function isNear(at: Here, out: Guest, count = 3): Promise<Guest> {
  const near = await at.computer.guest(count);
  await near.end.allow(at.computer.place);
  await until(() => !throughServer(at));
  await connection(at.link, "open");
  await until(() => out.gone);
  return near;
}

void test(
  "it goes back to the computer's own address, and keeps the server until that one answers",
  LIMIT,
  withServer(async (at, place) => {
    const out = await away(at, place);
    looksAgain(at);
    await until(() => at.clock.waiting.some(({ ms }) => ms === STAYS.lookMs));
    await hearsAll(out);
    assert.deepEqual([out.gone, throughServer(at)], [false, true]);
    await at.computer.open();
    looksAgain(at);
    await isNear(at, out);
    assert.ok(!at.clock.waiting.some(({ ms }) => ms === STAYS.lookMs), "It looks no more");
  }, STAYS),
);

void test(
  "it looks at once as the computer says another address, and as the person is back",
  LIMIT,
  withServer(async (at, place) => {
    const out = await away(at, place);
    await at.computer.open();
    await out.end.allow(at.computer.place);
    const near = await isNear(at, out);
    near.end.end();
    at.computer.leaveHome();
    await nextCall(at.clock);
    const again = await at.computer.guest(4);
    await again.end.allow(at.computer.place);
    await connection(at.link, "open");
    assert.equal(throughServer(at), true);
    await at.computer.open();
    at.link.front();
    await at.computer.guest(5);
  }, STAYS),
);

void test(
  "it changes over neither while an answer is to come nor while the person watches a page",
  LIMIT,
  withServer(async (at, place) => {
    const { link, computer } = at;
    const out = await away(at, place);
    await computer.open();
    const asked = link.ask("getJob", "7");
    const call = await callTo(out, "getJob");
    looksAgain(at);
    await out.end.send({ type: "answer", id: call.id, done: true, value: null });
    assert.deepEqual(await asked, { state: "done", value: null });
    link.tell(WATCH);
    // The word that an earlier tab is not watched any more can come after that.
    await out.end.send({ type: "unwatched", tab: WATCH.tab + 1 });
    await hearsAll(out);
    looksAgain(at);
    assert.deepEqual([looks(at), out.gone], [false, false]);
    link.tell({ type: "unwatch" });
    looksAgain(at);
    await isNear(at, out);
  }, STAYS),
);

void test(
  "what the person asks while it changes over goes out on the new connection, once",
  LIMIT,
  withServer(async (at, place) => {
    const out = await away(at, place);
    await at.computer.open();
    looksAgain(at);
    const near = await at.computer.guest(3);
    const asked = at.link.ask("getJob", "7");
    await near.end.allow(at.computer.place);
    const { id } = await callTo(near, "getJob");
    await near.end.send({ type: "answer", id, done: true, value: null });
    assert.deepEqual(await asked, { state: "done", value: null });
    assert.deepEqual([callsOf(out, "getJob").length, callsOf(near, "getJob").length], [0, 1]);
  }, STAYS),
);

void test(
  "what the person asks waits where a second address begins to change over as the first one fails",
  LIMIT,
  async () => {
    const stranger = new TestComputer();
    await stranger.open();
    const ready = Promise.withResolvers<WebSocket>();
    let [asks, opened]: [() => void, WebSocket | undefined] = [() => undefined, undefined];
    const dials: Dials = (url) => {
      if (url.includes("10.0.0.2") && opened !== undefined) return openAlready(opened);
      const socket = new WebSocket(url.includes("10.0.0.1") ? urlOf(stranger.place) : url);
      // It asks just after the address answered.
      if (url.includes("10.0.0.1"))
        queueMicrotask(() => socket.addEventListener("open", () => asks()));
      return socket;
    };
    try {
      await withServer(
        async (at, place) => {
          const out = await away(at, place);
          await at.computer.open();
          const socket = new WebSocket(urlOf(at.computer.place));
          socket.addEventListener("open", () => ready.resolve(socket));
          opened = await ready.promise;
          const asked = Promise.withResolvers<unknown>();
          asks = () => asked.resolve(at.link.ask("getJob", "7"));
          await out.end.allow({ hosts: ["10.0.0.1", "10.0.0.2"], port: 9 });
          const near = await isNear(at, out);
          const { id } = await callTo(near, "getJob");
          await near.end.send({ type: "answer", id, done: true, value: null });
          assert.deepEqual(await asked.promise, { state: "done", value: null });
          assert.equal(callsOf(out, "getJob").length, 0);
        },
        { ...STAYS, dials },
      )();
    } finally {
      stranger.close();
    }
  },
);

void test(
  "it looks again as the computer is back at the address it had",
  LIMIT,
  withServer(async (at, place) => {
    const out = await away(at, place);
    const { place: same } = at.computer;
    await out.end.allow(same);
    await hearsAll(out);
    await until(() => !looks(at));
    await out.end.allow({ hosts: [], port: 0 });
    await hearsAll(out);
    assert.equal(looks(at), false, "There is nowhere to look");
    await at.computer.open();
    await out.end.allow(same);
    await isNear(at, out);
  }, STAYS),
);

void test(
  "an app too old for the computer says so, and looks for no address any more",
  LIMIT,
  withServer(async (at, place) => {
    const out = await away(at, place);
    // It takes the connection, and never says a word.
    const silent = createServer().listen(0, HERE);
    await once(silent, "listening");
    const address = silent.address();
    assert.ok(address !== null && typeof address === "object");
    try {
      await out.end.allow({ hosts: [HERE], port: address.port });
      await until(() => looks(at));
      await out.end.say({ type: "fromLater" });
      await connection(at.link, "updatePhone");
      assert.deepEqual(at.clock.waiting, []);
    } finally {
      silent.close();
    }
  }, STAYS),
);

void test(
  "what the person asks is not known where the new connection ends before its welcome",
  LIMIT,
  withServer(async (at, place) => {
    const out = await away(at, place);
    await at.computer.open();
    looksAgain(at);
    const near = await at.computer.guest(3);
    await until(() => out.gone);
    const asked = at.link.ask("getJob", "7");
    near.end.end();
    assert.deepEqual(await asked, { state: "unknown" });
    await nextCall(at.clock);
    await isNear(at, out, 4);
  }, STAYS),
);

void test(
  "another computer that answers at the address changes nothing",
  LIMIT,
  withServer(async (at, place) => {
    const out = await away(at, place);
    const stranger = new TestComputer();
    await stranger.open();
    try {
      await out.end.allow(stranger.place);
      await until(() => stranger.calls === 1);
      const asked = at.link.ask("getJob", "7");
      const { id } = await callTo(out, "getJob");
      await out.end.send({ type: "answer", id, done: true, value: null });
      assert.deepEqual(await asked, { state: "done", value: null });
      assert.deepEqual([stranger.guests.length, throughServer(at)], [0, true]);
    } finally {
      stranger.close();
    }
  }, STAYS),
);

void test(
  "a phone does none of this",
  LIMIT,
  withServer(async (at, place) => {
    const out = await away(at, place);
    await at.computer.open();
    await out.end.allow(at.computer.place);
    at.link.front();
    await hearsAll(out);
    assert.equal(at.computer.calls, 2);
    assert.deepEqual(
      at.clock.waiting.map(({ ms }) => ms),
      [20_000],
    );
  }),
);

void test(
  "it calls a computer that is gone for long less often, until the person is back",
  LIMIT,
  () =>
    here(
      async (at) => {
        const { link, computer, clock } = at;
        await paired(at);
        computer.close();
        assert.equal(await nextCall(clock), 1000);
        clock.count = STAYS.restAfterMs;
        assert.equal(await nextCall(clock), STAYS.restMs);
        await until(() => clock.waiting.some(({ ms }) => ms === STAYS.restMs));
        link.front();
        assert.equal(await nextCall(clock), 1000);
      },
      undefined,
      STAYS,
    ),
);

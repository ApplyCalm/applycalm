// An app that stays connected for days, as on a second computer. While it has the computer through
// ApplyCalm's own server it looks for the direct way again, and it calls one that is gone less often.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { MeetingPlace } from "../../../../apps/desktop/tests/meeting-place.ts";
import type { Stays } from "../../src/phone-side/pace.ts";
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
import { type Guest, TestComputer, until } from "./test-computer.ts";

const STAYS: Stays = { lookMs: 180_000, restAfterMs: 300_000, restMs: 300_000 };
const WATCH = { type: "watch", tab: 3, width: 900, height: 700 } as const;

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
  await until(() => computer.calls === 2 && !clock.waiting.some(({ ms }) => ms === 5000));
  assert.equal(throughServer(at), true);
  return out;
}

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
    await out.end.send({ type: "beat", number: 7 });
    await until(() => out.heard.some(({ type }) => type === "beat"));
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
    looksAgain(at);
    await until(() => out.heard.some(({ type }) => type === "watch"));
    assert.deepEqual([computer.calls, out.gone], [2, false]);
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
    await out.end.send({ type: "beat", number: 7 });
    await until(() => out.heard.some(({ type }) => type === "beat"));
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

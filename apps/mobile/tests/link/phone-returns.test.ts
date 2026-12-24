// A phone that comes back to its computer: after its app was stopped as it waited for Allow, after
// a lost connection, and after the person changed their mind.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Redacted } from "effect";
import { until } from "./test-computer.ts";
import {
  allow,
  connection,
  failure,
  type Here,
  here,
  LIMIT,
  NAME,
  needs,
  nextCall,
  paired,
  ROW,
} from "./phone-here.ts";

const DIGITS = "042917";
const REFUSED = { type: "pair", state: "refused" } as const;

/** A phone that shows the digits while the person is asked about it. */
async function asking({ link, computer }: Here) {
  const invite = computer.invite();
  link.pair(invite, NAME);
  const guest = await computer.guest();
  await until(() => guest.heard.length > 0);
  await guest.end.answerPairing({ type: "pair", state: "waiting", digits: DIGITS });
  await until(() => {
    const view = link.view();
    return view.state === "pairing" && view.digits === DIGITS;
  });
  return { guest, invite };
}

void test("a phone allowed while its app was stopped is let in when the app is back", LIMIT, () =>
  here(async (at) => {
    const { link, computer, clock } = at;
    const { guest, invite } = await asking(at);
    link.back();
    // The app runs again after its time without a word was over.
    clock.pass();
    await until(() => guest.gone);
    assert.deepEqual(link.view(), { state: "pairing", digits: DIGITS });
    assert.deepEqual(clock.waiting, []);
    link.front();
    const back = await computer.guest(2);
    assert.deepEqual(back.key, guest.key);
    await until(() => back.heard.length > 0);
    const [asked] = back.heard;
    assert(asked?.type === "pair");
    assert.equal(Redacted.value(asked.code), Redacted.value(invite.code));
    await back.end.allow(computer.place);
    await connection(link, "open");
  }),
);

void test("a phone nobody allowed says that the connection ended", LIMIT, () =>
  here(async (at) => {
    const { guest } = await asking(at);
    guest.end.end();
    assert.equal(await nextCall(at.clock), 1000);
    const back = await at.computer.guest(2);
    await until(() => back.heard.length > 0);
    await back.end.answerPairing(REFUSED);
    back.end.end();
    assert.equal(await failure(at.link), "lost");
    assert.deepEqual(at.clock.waiting, []);
  }),
);

void test("a phone whose computer is gone for good stops asking to be let in", LIMIT, () =>
  here(async (at) => {
    await asking(at);
    at.computer.close();
    const waits: number[] = [];
    for (let calls = 0; calls < 5; calls += 1) waits.push(await nextCall(at.clock));
    assert.deepEqual(waits, [1000, 2000, 4000, 8000, 15_000]);
    assert.equal(await failure(at.link), "lost");
  }),
);

void test("a person who cancels just after Allow is off the computer's list too", LIMIT, () =>
  here(async (at) => {
    const { promise, resolve } = Promise.withResolvers<void>();
    at.box.slow = promise;
    at.link.pair(at.computer.invite(), NAME);
    const guest = await at.computer.guest();
    const { asked } = at.clock;
    await allow(at, guest);
    await until(() => at.clock.asked > asked);
    at.link.stopPairing();
    resolve();
    await until(() => guest.gone);
    assert.deepEqual(guest.heard.at(-1), { type: "unpair" });
  }),
);

void test("a person who cancels as Allow is on its way is off the computer's list too", LIMIT, () =>
  here(async (at) => {
    const { guest } = await asking(at);
    const told = guest.end.allow(at.computer.place);
    at.link.stopPairing();
    await told;
    assert.deepEqual(at.link.view(), { state: "alone", removed: false });
    await until(() => guest.gone);
    assert.deepEqual(guest.heard.at(-1), { type: "unpair" });
  }),
);

void test("a list from before a lost connection is old until the new one comes", LIMIT, () =>
  here(async (at) => {
    const { link, computer, clock } = at;
    const list = () => {
      const view = link.view();
      return view.state === "paired" ? { old: view.old, rows: view.waiting?.length } : undefined;
    };
    const guest = await paired(at);
    assert.deepEqual(list(), { old: false, rows: undefined });
    await guest.end.send(needs(ROW));
    await until(() => list()?.rows === 1);
    assert.deepEqual(list(), { old: false, rows: 1 });
    guest.end.end();
    await connection(link, "calling");
    assert.deepEqual(list(), { old: true, rows: 1 });
    await nextCall(clock);
    const back = await computer.guest(2);
    await back.end.allow(computer.place);
    await connection(link, "open");
    assert.deepEqual(list(), { old: true, rows: 1 });
    await back.end.send(needs());
    await until(() => list()?.rows === 0);
    assert.deepEqual(list(), { old: false, rows: 0 });
  }),
);

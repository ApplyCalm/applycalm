// What the person sees of a phone that comes and goes while they decide about it. A scripted phone
// calls over a real socket (phone-desk.ts). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { pairPhone } from "@applycalm/core/paired-devices";
import type { Invite } from "@applycalm/core/phone-link/invite";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { PhoneEnd } from "@applycalm/core/phone-link/link";
import type { FromComputer, Place } from "@applycalm/core/phone-link/messages";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { PhoneGuests } from "../../src/main/phone-guests.ts";
import { STRANGER_MS } from "../../src/main/phone-listener.ts";
import type { Caller } from "../../src/main/phone-socket.ts";
import { waitsNow } from "../../src/main/waits-now.ts";
import { scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import {
  asking,
  type Desk,
  deskOn,
  HERE,
  isAllowed,
  isRefused,
  liveWith,
  newInvite,
  paired,
  withPhones,
} from "./phone-desk.ts";

/** A phone that asks, and the number of the question about it. */
async function asks(desk: Desk) {
  const invite = await newInvite(desk);
  const phone = scriptedPhone(invite);
  assert.deepEqual(await phone.next(), { type: "opened" });
  await phone.ask("Rana’s phone");
  assert.equal((await phone.next()).type, "pair");
  return { phone, invite, ask: (await asking(desk)).ask };
}

async function calls(invite: Invite, own?: ScriptedPhone["own"]): Promise<ScriptedPhone> {
  const phone = scriptedPhone(invite, own);
  assert.deepEqual(await phone.next(), { type: "opened" });
  return phone;
}

const sql = ({ workspace }: Desk, statement: string) =>
  workspace(Effect.flatMap(SqlClient.SqlClient, (client) => client.unsafe(statement)));

/** Runs `body` while the time a phone was last here cannot be saved. */
async function withBrokenDisk(desk: Desk, body: () => Promise<void>): Promise<void> {
  await sql(
    desk,
    `CREATE TRIGGER broken BEFORE UPDATE OF last_seen_at ON paired_devices
     BEGIN SELECT RAISE(ABORT, 'A made-up fault of the disk'); END`,
  );
  try {
    await body();
  } finally {
    await sql(desk, "DROP TRIGGER broken");
  }
}

void test("Allow does not add a phone that left before it, and the page says it left", () =>
  withPhones(async (desk) => {
    const { phone, invite, ask } = await asks(desk);
    // Another caller's look in the store holds up the answer, and the phone leaves meanwhile.
    const release = desk.holdWorkspace();
    await calls(invite);
    const answered = desk.access.answer(ask, true);
    phone.leave();
    // The computer has seen it leave once a whole greeting after it is done.
    await calls(invite);
    release();
    await answered;
    const { phones, pairing } = await desk.until((view) =>
      view.pairing?.state === "asking" ? undefined : view,
    );
    assert.deepEqual([phones, pairing], [[], { state: "gone" }]);
  }));

void test("the page hears that a phone left though the time cannot be saved", () =>
  withPhones(async (desk) => {
    const { phone, invite } = await paired(desk, "Rana’s phone");
    await withBrokenDisk(desk, async () => {
      const told = desk.told();
      phone.leave();
      // Another phone is refused after the computer has dealt with the leaving.
      const other = await calls(invite);
      await other.ask("Another phone");
      await isRefused(other);
      assert.equal((await desk.access.view()).phones[0]?.here, false);
      assert.ok(desk.told() > told, "The page still shows the phone as connected");
      assert.equal(desk.faults.splice(0).length, 1);
    });
  }));

void test("the question goes once the phone is allowed though the time cannot be saved", () =>
  withPhones(async (desk) => {
    const { phone, ask } = await asks(desk);
    await withBrokenDisk(desk, async () => {
      const told = desk.told();
      await assert.rejects(desk.access.answer(ask, true));
      assert.ok(desk.told() > told, "The page still asks about the phone");
      const { pairing, phones } = await desk.access.view();
      assert.deepEqual([pairing, phones.length, phones[0]?.here], [null, 1, true]);
      await isAllowed(phone);
    });
  }));

void test("a caller whose time is up cannot push the same phone's connection out", () =>
  withPhones(async (desk) => {
    const { phone, invite } = await paired(desk, "Rana’s phone");
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const ready = Promise.withResolvers<void>();
      const slow = scriptedPhone(invite, phone.own, ready.promise);
      // Another caller's look in the store holds up the end of the slow one's five seconds.
      const release = desk.holdWorkspace();
      await calls(invite);
      mock.timers.tick(STRANGER_MS);
      ready.resolve();
      assert.deepEqual(await slow.next(), { type: "opened" });
      release();
      assert.deepEqual(await slow.next(), { type: "closed" });
      await phone.send({ type: "call", id: 4, name: "getJob", input: "1" });
      assert.deepEqual(await phone.next(), { type: "answer", id: 4, done: false });
    } finally {
      mock.timers.reset();
    }
  }));

void test("a phone's second connection gets in once the person allowed the phone", () =>
  withPhones(async (desk) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { phone, invite, ask } = await asks(desk);
      const second = await calls(invite, phone.own);
      await desk.access.answer(ask, true);
      await isAllowed(phone);
      mock.timers.tick(STRANGER_MS);
      await isAllowed(second);
      assert.deepEqual(await phone.next(), { type: "closed" });
      const { phones } = await desk.access.view();
      assert.deepEqual([phones.length, phones[0]?.here], [1, true]);
    } finally {
      mock.timers.reset();
    }
  }));

void test("a phone's older connection does not push out the newer one the person allowed", () =>
  withPhones(async (desk) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      // The phone loses its network before it asks, and calls again.
      const invite = await newInvite(desk);
      const silent = await calls(invite);
      const phone = await calls(invite, silent.own);
      await phone.ask("Rana’s phone");
      assert.equal((await phone.next()).type, "pair");
      await desk.access.answer((await asking(desk)).ask, true);
      await isAllowed(phone);
      mock.timers.tick(STRANGER_MS);
      assert.deepEqual(await silent.next(), { type: "closed" });
      await phone.send({ type: "call", id: 5, name: "getJob", input: "1" });
      assert.deepEqual(await phone.next(), { type: "answer", id: 5, done: false });
      assert.equal((await desk.access.view()).phones[0]?.here, true);
    } finally {
      mock.timers.reset();
    }
  }));

void test("a second connection that gives a code gets in too, and is not asked about again", () =>
  withPhones(async (desk) => {
    const { phone, invite, ask } = await asks(desk);
    const [second, third] = [await calls(invite, phone.own), await calls(invite, phone.own)];
    await desk.access.answer(ask, true);
    await isAllowed(phone);
    // The code is used up, and the person has allowed the phone with it.
    await second.ask("Rana’s phone");
    await isAllowed(second);
    const { code } = await newInvite(desk);
    await third.ask("Rana’s phone", code);
    await isAllowed(third);
    // It hears that once.
    await third.send({ type: "call", id: 6, name: "getJob", input: "1" });
    assert.deepEqual(await third.next(), { type: "answer", id: 6, done: false });
    const { phones, pairing } = await desk.until((view) =>
      view.pairing?.state === "code" ? undefined : view,
    );
    assert.deepEqual([phones.length, pairing], [1, null]);
  }));

void test("while the person is asked about a phone, its second connection ends and is not refused", () =>
  withPhones(async (desk) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { phone, invite, ask } = await asks(desk);
      const [silent, eager] = [await calls(invite, phone.own), await calls(invite, phone.own)];
      await eager.ask("Rana’s phone");
      assert.deepEqual(await eager.next(), { type: "closed" });
      const stranger = await calls(invite);
      mock.timers.tick(STRANGER_MS);
      assert.deepEqual(await silent.next(), { type: "closed" });
      await isRefused(stranger);
      await desk.access.answer(ask, true);
      await isAllowed(phone);
    } finally {
      mock.timers.reset();
    }
  }));

void test("an older connection gets in when the newer one leaves while it is looked up", () =>
  withPhones(async (desk) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const invite = await newInvite(desk);
      const older = await calls(invite);
      const newer = await calls(invite, older.own);
      await newer.ask("Rana’s phone");
      assert.equal((await newer.next()).type, "pair");
      await desk.access.answer((await asking(desk)).ask, true);
      await isAllowed(newer);
      const release = desk.holdWorkspace();
      mock.timers.tick(STRANGER_MS);
      newer.leave();
      // The computer has seen it leave once a whole greeting after it is done.
      await calls(invite);
      release();
      await isAllowed(older);
      await desk.access.stopPairing();
      assert.equal((await desk.access.view()).phones[0]?.here, true);
    } finally {
      mock.timers.reset();
    }
  }));

void test("a caller whose time is up is closed though its phone cannot be looked up", () =>
  withPhones(async (desk) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const invite = await newInvite(desk);
      const caller = await calls(invite);
      // The first look at it is over by the time this is.
      await desk.access.stopPairing();
      await sql(desk, "ALTER TABLE paired_devices RENAME TO away");
      mock.timers.tick(STRANGER_MS);
      assert.deepEqual(await caller.next(), { type: "closed" });
      await sql(desk, "ALTER TABLE away RENAME TO paired_devices");
      assert.equal(desk.faults.splice(0).length, 1);
    } finally {
      mock.timers.reset();
    }
  }));

void test("a phone let in late whose time cannot be saved is closed, and the page is told", () =>
  withPhones(async (desk) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const { phone, invite, ask } = await asks(desk);
      const second = await calls(invite, phone.own);
      await desk.access.answer(ask, true);
      await isAllowed(phone);
      phone.leave();
      await desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
      await withBrokenDisk(desk, async () => {
        const told = desk.told();
        mock.timers.tick(STRANGER_MS);
        await isAllowed(second);
        assert.deepEqual(await second.next(), { type: "closed" });
        // The phone sees the end before the computer's own socket does, so this waits for the news.
        await desk.until(() => (desk.told() > told ? true : undefined));
        // The step that told the page is over once another one is.
        await desk.access.stopPairing();
        assert.equal((await desk.access.view()).phones[0]?.here, false);
      });
      // Its coming and its going, neither of which could be saved.
      assert.equal(desk.faults.splice(0).length, 2);
    } finally {
      mock.timers.reset();
    }
  }));

void test("a phone whose person cancels just after Allow is off the list again", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    await phone.send({ type: "unpair" });
    assert.deepEqual(await phone.next(), { type: "closed" });
    await desk.until(({ phones }) => (phones.length === 0 ? true : undefined));
  }));

void test("a phone that cancels while Allow is being saved is off the list again", () =>
  withPhones(async (desk) => {
    const { phone, ask } = await asks(desk);
    const release = desk.holdWorkspace();
    const answered = desk.access.answer(ask, true);
    await phone.send({ type: "unpair" });
    assert.deepEqual(await phone.next(), { type: "closed" });
    release();
    await answered;
    await desk.until(({ phones, pairing }) =>
      phones.length === 0 && pairing?.state !== "asking" ? true : undefined,
    );
  }));

const nothing = () => undefined;
/** This computer's address on Tailscale, as a socket that arrived there has it. */
const THERE = { host: "100.64.0.9", port: 23_456 };

/** The guests of one computer over the store of `desk`, and where each of them came to. */
function guestsOf({ workspace, live }: Desk, place: () => Place) {
  const came: (readonly [number, unknown])[] = [];
  const faults: unknown[] = [];
  const guests = new PhoneGuests({
    workspace,
    waits: waitsNow({
      workspace,
      busy: () => false,
      page: nothing,
      later: nothing,
      changed: nothing,
    }),
    line: async () => undefined,
    place,
    makeCall: async () => undefined,
    meeting: undefined,
    live: liveWith(live),
    changed: nothing,
    cameTo: async (phone, at) => {
      came.push([phone, at]);
      throw new Error("A made-up fault of the disk");
    },
    removed: async () => undefined,
    failed: (error) => faults.push(error),
  });
  return { guests, came, faults };
}

/** One way of a connection, which a test carries to the other end itself. */
const wire = (sent: Uint8Array[]) => ({
  send: (frame: Uint8Array) => void sent.push(frame),
  close: nothing,
});

/** The phone that holds `own` calls `guests`, with both ends of its connection in the test's hands
 * in place of a network. It gives what the phone hears until nothing more is under way. */
async function callsOver(
  guests: PhoneGuests,
  own = nodeCrypto.newKeyPair(),
  at: Caller["at"] = THERE,
) {
  const computer = nodeCrypto.newKeyPair();
  const heard: FromComputer["type"][] = [];
  const fromPhone: Uint8Array[] = [];
  const fromComputer: Uint8Array[] = [];
  const phone = new PhoneEnd(nodeCrypto, { own, theirKey: computer.publicKey }, wire(fromPhone), {
    opened: () => undefined,
    message: ({ type }) => heard.push(type),
    ended: (why) => assert.fail(why),
  });
  const visit = guests.meet(computer, {
    wire: wire(fromComputer),
    known: () => undefined,
    at,
  });
  await phone.start();
  while (fromPhone.length + fromComputer.length > 0) {
    for (const frame of fromPhone.splice(0)) await visit.receive(frame);
    for (const frame of fromComputer.splice(0)) await phone.receive(frame);
  }
  return heard;
}

void test("a phone that came over Tailscale is let in though that cannot be noted", async () => {
  const desk = await deskOn();
  const { guests, came, faults } = guestsOf(desk, () => ({
    hosts: [HERE, THERE.host],
    port: 23_456,
  }));
  const own = nodeCrypto.newKeyPair();
  const id = await desk.workspace(pairPhone({ name: "Rana’s phone", publicKey: own.publicKey }));
  assert.deepEqual(await callsOver(guests, own), ["pair", "needsYou"]);
  assert.deepEqual(came, [[id, THERE]]);
  assert.equal(faults.length, 1, "The log says it");
  assert.equal(guests.isHere(id), true);
  // A stranger there is no phone of the person's.
  assert.deepEqual(await callsOver(guests), []);
  assert.equal(came.length, 1);
});

void test("a phone is noted where it came, also as the computer's place changes right then", async () => {
  const desk = await deskOn();
  // The phone hears the first. By the time it is noted, Tailscale is off and the port another one.
  const places = [{ hosts: [HERE, THERE.host], port: THERE.port }];
  const { guests, came } = guestsOf(desk, () => places.shift() ?? { hosts: [HERE], port: 23_457 });
  const own = nodeCrypto.newKeyPair();
  const id = await desk.workspace(pairPhone({ name: "Rana’s phone", publicKey: own.publicKey }));
  await callsOver(guests, own);
  assert.deepEqual(came, [[id, THERE]]);
});

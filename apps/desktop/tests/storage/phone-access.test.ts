// Phone access from end to end inside the main process: a scripted phone on a real socket, a real
// workspace and real settings. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, rmdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { once } from "node:events";
import { hostname } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import { type Invite, readInvite } from "@applycalm/core/phone-link/invite";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { computerName } from "../../src/main/computer-name.ts";
import { LOOK_MS } from "../../src/main/phone-access.ts";
import { callsListed } from "../../src/main/phone-calls.ts";
import { PHONE_KEY_FILE } from "../../src/main/phone-key.ts";
import { STRANGER_MS } from "../../src/main/phone-listener.ts";
import { readSettings } from "../../src/main/settings-store.ts";
import { hearsPast, scriptedPhone } from "../scripted-phone.ts";
import {
  asking,
  deskOn,
  HERE,
  isAllowed,
  isRefused,
  newInvite,
  paired,
  shows,
  withPhones,
} from "./phone-desk.ts";

void test("a phone the person allows is listed, and is known when it calls again", () =>
  withPhones(async (desk) => {
    const { phone, invite } = await paired(desk, "هاتف رنا");
    const view = await desk.access.view();
    assert.equal(view.pairing, null);
    assert.deepEqual(
      view.phones.map(({ name, here }) => ({ name, here })),
      [{ name: "هاتف رنا", here: true }],
    );
    // Its network came back before this computer saw that it had gone.
    const again = scriptedPhone(invite, phone.own);
    assert.deepEqual(await again.next(), { type: "opened" });
    const { hosts, port } = await isAllowed(again);
    assert.deepEqual([hosts, port], [invite.hosts, invite.port]);
    assert.deepEqual(await phone.next(), { type: "closed" });
    assert.equal((await desk.access.view()).phones[0]?.here, true);
    again.leave();
    await desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
  }));

void test("a phone the person refuses is told so, and is not listed", () =>
  withPhones(async (desk) => {
    const phone = scriptedPhone(await newInvite(desk));
    await phone.next();
    await phone.ask("Somebody’s phone");
    const { ask } = await asking(desk);
    await phone.next();
    await desk.access.answer(ask, false);
    await isRefused(phone);
    const next = scriptedPhone(await newInvite(desk));
    await next.next();
    await next.ask("Another phone");
    await asking(desk);
    // A second press on the dialog of the first, still closing, says nothing about this one.
    await desk.access.answer(ask, true);
    const { phones, pairing } = await desk.access.view();
    assert.deepEqual([phones, pairing?.state], [[], "asking"]);
  }));

/** A new phone gives the code of `invite`, and is refused. */
async function codeRefused(invite: Invite) {
  const phone = scriptedPhone(invite);
  assert.deepEqual(await phone.next(), { type: "opened" });
  await phone.ask("Another phone");
  await isRefused(phone);
}

void test("a used, an older, a put away and an expired code are each refused", () =>
  withPhones(async (desk) => {
    const { invite: used } = await paired(desk, "Rana’s phone");
    await codeRefused(used);
    const older = await newInvite(desk);
    const newer = await newInvite(desk);
    await codeRefused(older);
    assert.equal((await desk.access.view()).pairing?.state, "code");
    await desk.access.stopPairing();
    await codeRefused(newer);
    const late = await newInvite(desk);
    mock.timers.enable({ apis: ["Date"], now: Date.now() + 5 * 60_000 });
    try {
      await codeRefused(late);
    } finally {
      mock.timers.reset();
    }
    assert.equal((await desk.access.view()).phones.length, 1);
  }));

void test("a phone that wants another computer finds that this is not the one", () =>
  withPhones(async (desk) => {
    const invite = await newInvite(desk);
    const phone = scriptedPhone({ ...invite, key: nodeCrypto.newKeyPair().publicKey });
    assert.deepEqual(await phone.next(), { type: "closed" });
    assert.equal((await desk.access.view()).pairing?.state, "code");
  }));

void test("a removed phone is cut off at once, and its key is refused from then on", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Lost phone");
    const [listed] = (await desk.access.view()).phones;
    await desk.access.remove(Number(listed?.id));
    await isRefused(phone);
    assert.deepEqual((await desk.access.view()).phones, []);
    // Not even with a code the person shows now, which stays good for another phone.
    const again = scriptedPhone(await newInvite(desk), phone.own);
    assert.deepEqual(await again.next(), { type: "opened" });
    await isRefused(again);
    assert.equal((await desk.access.view()).pairing?.state, "code");
  }));

void test("a phone nobody knows is refused after five seconds without a code", () =>
  withPhones(async (desk) => {
    const invite = await newInvite(desk);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const phone = scriptedPhone(invite);
      assert.deepEqual(await phone.next(), { type: "opened" });
      mock.timers.tick(STRANGER_MS);
      await isRefused(phone);
    } finally {
      mock.timers.reset();
    }
  }));

void test("a phone waits for the person as long as they take, and its leaving is said", () =>
  withPhones(async (desk) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const phone = scriptedPhone(await newInvite(desk));
      await phone.next();
      await phone.ask("Rana’s phone");
      const { ask } = await asking(desk);
      await phone.next();
      mock.timers.tick(60 * 60_000);
      assert.equal((await desk.access.view()).pairing?.state, "asking");
      phone.leave();
      await desk.until(shows("gone"));
      await desk.access.answer(ask, true);
      assert.deepEqual((await desk.access.view()).phones, []);
    } finally {
      mock.timers.reset();
    }
  }));

void test("a phone hears its digits again while the person is asked, so it knows the computer is there", async () => {
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    await withPhones(async (desk) => {
      const phone = scriptedPhone(await newInvite(desk));
      assert.deepEqual(await phone.next(), { type: "opened" });
      await phone.ask("Rana’s phone");
      const { digits } = await asking(desk);
      const waiting = { type: "pair", state: "waiting", digits };
      assert.deepEqual(await phone.next(), waiting);
      mock.timers.tick(LOOK_MS);
      assert.deepEqual(await phone.next(), waiting);
    });
  } finally {
    mock.timers.reset();
  }
});

void test("an allowed phone that reads a new code is not asked about again", () =>
  withPhones(async (desk) => {
    const { phone, invite } = await paired(desk, "Rana’s phone");
    // The code it came in with is used up, which takes nothing from it.
    await phone.ask("Rana’s phone", invite.code);
    const { code } = await newInvite(desk);
    await phone.ask("Rana’s phone", code);
    const heard = await phone.next();
    assert.ok(heard.type === "pair" && heard.state === "allowed");
    assert.equal((await desk.access.view()).pairing, null);
    assert.equal((await desk.access.view()).phones.length, 1);
  }));

void test("turning Phone access off ends the connections and keeps the phones and the port", async () => {
  const desk = await deskOn();
  assert.deepEqual((await desk.access.view()).access, { state: "off" });
  assert.equal(desk.access.on, false);
  await desk.access.turn(true);
  assert.equal(desk.access.on, true);
  const { phone, invite } = await paired(desk, "Rana’s phone");
  await desk.access.showCode();
  await desk.access.turn(false);
  await desk.access.turn(true);
  assert.equal((await desk.access.view()).pairing, null);
  await desk.access.turn(false);
  assert.deepEqual(await phone.next(), { type: "closed" });
  assert.deepEqual(await scriptedPhone(invite, phone.own).next(), { type: "closed" });
  // Nothing listens at the next start either, until it is turned on again.
  const next = await deskOn(desk.data);
  await next.access.start();
  const { access, phones } = await next.access.view();
  assert.deepEqual([access, phones.length, phones[0]?.here], [{ state: "off" }, 1, false]);
  await next.access.turn(true);
  await next.access.quit();
  const third = await deskOn(desk.data);
  await third.access.start();
  const again = scriptedPhone(invite, phone.own);
  assert.deepEqual(await again.next(), { type: "opened" });
  assert.equal((await isAllowed(again)).port, invite.port);
  await third.access.quit();
  assert.deepEqual(await again.next(), { type: "closed" });
  assert.deepEqual([...desk.faults, ...next.faults, ...third.faults], []);
});

void test("Phone access goes off though the time a phone was last here cannot be saved", async () => {
  const desk = await deskOn();
  await desk.access.turn(true);
  const { phone, invite } = await paired(desk, "Rana’s phone");
  await desk.workspace(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`DROP TABLE paired_devices`;
    }),
  );
  await assert.rejects(desk.access.turn(false));
  assert.deepEqual(await phone.next(), { type: "closed" });
  assert.deepEqual(await scriptedPhone(invite, phone.own).next(), { type: "closed" });
  const { settings } = await readSettings(join(desk.data, "settings.json"), ["en"]);
  assert.equal(settings.phones?.on, false);
});

void test("an Off that could not be saved is said, as Phone access comes back at the next start", async () => {
  const desk = await deskOn();
  await desk.access.turn(true);
  const { phone, invite } = await paired(desk, "Rana’s phone");
  // A folder where the settings are written first.
  const inTheWay = join(desk.data, "settings.json.next");
  mkdirSync(inTheWay);
  const told = desk.told();
  await assert.rejects(desk.access.turn(false));
  assert.ok(desk.told() > told);
  assert.deepEqual((await desk.access.view()).access, { state: "offNotSaved" });
  assert.equal(desk.access.turnedOff, true);
  // Nobody gets in for now.
  assert.deepEqual(await phone.next(), { type: "closed" });
  assert.deepEqual(await scriptedPhone(invite, phone.own).next(), { type: "closed" });
  const next = await deskOn(desk.data);
  await next.access.start();
  assert.deepEqual((await next.access.view()).access, { state: "on" });
  await next.access.quit();
  // On works from there, as the file says On already, and Off does once it can be saved.
  await desk.access.turn(true);
  assert.deepEqual((await desk.access.view()).access, { state: "on" });
  assert.equal(desk.access.turnedOff, false);
  await assert.rejects(desk.access.turn(false));
  rmdirSync(inTheWay);
  await desk.access.turn(false);
  assert.deepEqual((await desk.access.view()).access, { state: "off" });
  const last = await deskOn(desk.data);
  await last.access.start();
  assert.deepEqual((await last.access.view()).access, { state: "off" });
});

void test("a code asked for as Phone access goes off is not on show when it comes back", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    // Off cuts the phone, and then waits to save when it was last here.
    const release = desk.holdWorkspace();
    const off = desk.access.turn(false);
    assert.deepEqual(await phone.next(), { type: "closed" });
    const code = desk.access.showCode();
    release();
    await Promise.all([off, code]);
    await desk.access.turn(true);
    assert.equal((await desk.access.view()).pairing, null);
    // Neither is one whose panel is closed before it is made.
    await Promise.all([desk.access.showCode(), desk.access.stopPairing()]);
    assert.equal((await desk.access.view()).pairing, null);
  }));

/** Runs `body` with the clock of the looks for a network in the test's hands. */
function movingAbout(body: Parameters<typeof withPhones>[0]): Promise<void> {
  mock.timers.enable({ apis: ["setInterval"] });
  return withPhones(body).finally(() => mock.timers.reset());
}

void test("a code and a phone's call come through a move to another network without a fault", () =>
  movingAbout(async (desk) => {
    const { phone, invite } = await paired(desk, "Rana’s phone");
    await newInvite(desk);
    const release = desk.holdWorkspace();
    const again = scriptedPhone(invite, phone.own);
    assert.deepEqual(await again.next(), { type: "opened" });
    desk.addresses = ["::1"];
    mock.timers.tick(10_000);
    // The old address is closed now, and the new one is not open yet.
    release();
    await desk.access.view();
    const shown = await desk.until(({ pairing }) =>
      pairing?.state === "code" && pairing.text.includes("::1") ? pairing.text : undefined,
    );
    assert.deepEqual(readInvite(shown)?.hosts, ["::1"]);
    assert.deepEqual(await phone.next(), { type: "closed" });
  }));

void test("a connected phone hears of another address of the computer, once", () =>
  movingAbout(async (desk) => {
    const { phone, invite } = await paired(desk, "Rana’s phone");
    desk.addresses = [HERE, "::1"];
    mock.timers.tick(LOOK_MS);
    const place = { hosts: [HERE, "::1"], port: invite.port, ...computerName(hostname()) };
    const said = { calls: callsListed(false), phone: "Rana’s phone", now: 0 };
    const allowed = { type: "pair", state: "allowed", ...place, ...said };
    // Its time is another at each word (phone-rename.test.ts).
    assert.deepEqual({ ...(await hearsPast("list", phone)), now: 0 }, allowed);
    // The next look finds the same addresses, so the phone hears its list and nothing else.
    mock.timers.tick(LOOK_MS);
    await desk.access.turn(true);
    await phone.send({ type: "call", id: 1, name: "getJob", input: "1" });
    assert.deepEqual(await hearsPast("list", phone), { type: "answer", id: 1, done: false });
  }));

void test("a code ends with the network and does not come back with another one", () =>
  movingAbout(async (desk) => {
    const invite = await newInvite(desk);
    for (const [addresses, state] of [
      [[], "noAddress"],
      [[HERE], "on"],
    ] as const) {
      desk.addresses = addresses;
      mock.timers.tick(10_000);
      await desk.until(({ access }) => (access.state === state ? true : undefined));
    }
    assert.equal((await desk.access.view()).pairing, null);
    await codeRefused(invite);
  }));

void test("a port taken on one network only is said, and another port is open on both", () =>
  withPhones(async (desk) => {
    const { port } = await newInvite(desk);
    await desk.access.turn(false);
    const other = createServer().unref();
    other.listen(port, "::1");
    await once(other, "listening");
    desk.addresses = [HERE, "::1"];
    await desk.access.turn(true);
    assert.deepEqual((await desk.access.view()).access, { state: "on", taken: true });
    assert.deepEqual((await newInvite(desk)).hosts, [HERE]);
    await desk.access.otherPort();
    assert.deepEqual((await desk.access.view()).access, { state: "on" });
    const invite = await newInvite(desk);
    assert.notEqual(invite.port, port);
    assert.deepEqual(invite.hosts, [HERE, "::1"]);
    other.close();
  }));

void test("another port that cannot be saved leaves the phones where they were", () =>
  withPhones(async (desk) => {
    const { phone, invite } = await paired(desk, "Rana’s phone");
    const other = createServer().unref();
    other.listen(invite.port, "::1");
    await once(other, "listening");
    desk.addresses = [HERE, "::1"];
    // Off and On read the addresses again.
    await desk.access.turn(false);
    await desk.access.turn(true);
    assert.deepEqual(await phone.next(), { type: "closed" });
    const again = scriptedPhone(invite, phone.own);
    assert.deepEqual(await again.next(), { type: "opened" });
    await isAllowed(again);
    // From the moment the new port is looked for, nothing can be saved.
    const inTheWay = join(desk.data, "settings.json.next");
    Object.defineProperty(desk, "addresses", {
      get: () => {
        mkdirSync(inTheWay, { recursive: true });
        return [HERE, "::1"];
      },
    });
    const [moved] = await Promise.allSettled([desk.access.otherPort()]);
    rmdirSync(inTheWay);
    await again.send({ type: "call", id: 7, name: "getJob", input: "1" });
    assert.deepEqual(await again.next(), { type: "answer", id: 7, done: false });
    assert.equal(moved.status, "rejected");
    assert.deepEqual((await desk.access.view()).access, { state: "on", taken: true });
    const { settings } = await readSettings(join(desk.data, "settings.json"), ["en"]);
    assert.deepEqual(settings.phones, { on: true, port: invite.port });
    other.close();
  }));

void test("no network, a port another program holds and a broken key are each said", async () => {
  const desk = await deskOn();
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    desk.addresses = [];
    await desk.access.turn(true);
    assert.deepEqual((await desk.access.view()).access, { state: "noAddress" });
    desk.addresses = [HERE];
    mock.timers.tick(10_000);
    await desk.until(({ access }) => (access.state === "on" ? true : undefined));
    const hasty = scriptedPhone(await newInvite(desk));
    assert.deepEqual(await hasty.next(), { type: "opened" });
    await hasty.ask("Hasty phone");
    await asking(desk);
    await hasty.next();
    // The question goes with the network, as no new code can take its place.
    desk.addresses = [];
    mock.timers.tick(10_000);
    await desk.until(({ access }) => (access.state === "noAddress" ? true : undefined));
    assert.deepEqual(await hasty.next(), { type: "closed" });
    assert.equal((await desk.access.view()).pairing, null);
    desk.addresses = [HERE];
    mock.timers.tick(10_000);
    await desk.until(({ access }) => (access.state === "on" ? true : undefined));
    const { port } = await newInvite(desk);
    await desk.access.turn(false);
    const other = createServer().unref();
    other.listen(port, HERE);
    await once(other, "listening");
    await desk.access.turn(true);
    assert.deepEqual((await desk.access.view()).access, { state: "portTaken" });
    await desk.access.showCode();
    assert.equal((await desk.access.view()).pairing, null);
    await desk.access.otherPort();
    assert.notEqual((await newInvite(desk)).port, port);
    other.close();
    assert.deepEqual(desk.faults, []);
  } finally {
    await desk.access.quit();
    mock.timers.reset();
  }
  writeFileSync(join(desk.data, PHONE_KEY_FILE), "cut off");
  const next = await deskOn(desk.data);
  await next.access.start();
  assert.deepEqual((await next.access.view()).access, { state: "failed" });
  assert.equal(next.faults.length, 1);
  await next.access.quit();
});

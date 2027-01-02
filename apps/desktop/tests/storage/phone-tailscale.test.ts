// What Settings' Phones hears of Tailscale: whether this computer has it on, and of each phone
// whether it keeps the address there and whether it ever came that way. The network is a list of
// addresses that the test gives Phone access, and every socket is on this computer's own. Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mock, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { Place } from "@applycalm/core/phone-link/messages";
import { keyOfPhone, pairPhone, removePhone } from "@applycalm/core/paired-devices";
import type { Schema } from "effect";
import { THE_PAGE } from "../../src/main/asker.ts";
import { CONFIRM_PLACE } from "../../src/main/phone-calls.ts";
import { PHONE_TAILSCALE_FILE, PhoneTailscale } from "../../src/main/phone-tailscale.ts";
import { hearsPast, type ScriptedPhone } from "../scripted-phone.ts";
import { type Desk, deskOn, HERE, paired, serve } from "./phone-desk.ts";

/** Addresses of Tailscale's that no computer has, and the second one of another account. */
const [THERE, ELSEWHERE] = ["100.64.0.9", "100.64.0.77"] as const;
const PHONE = "Rana’s phone";

/** Runs `body` with Phone access on at `addresses`, and with no fault of the app's own. */
async function at(addresses: readonly string[], body: (desk: Desk) => Promise<void>) {
  const desk = await opens(addresses);
  await desk.access.turn(true);
  await body(desk);
  assert.deepEqual(desk.faults, []);
  await desk.access.quit();
}

/** One start of the app, which serves the phone's word of its address as phones-ipc.ts does. */
async function opens(addresses: readonly string[], data?: string): Promise<Desk> {
  const desk = await deskOn(data);
  desk.addresses = addresses;
  const { access, calls } = desk;
  serve(calls, CONFIRM_PLACE, Place, (place, asker) => access.confirmPlace(place, asker));
  return desk;
}

/** The phone says what it keeps, and hears whether the computer took it. */
async function confirms(phone: ScriptedPhone, input: Schema.Json): Promise<boolean> {
  await phone.send({ type: "call", id: 7, name: "confirmPlace", input });
  for (;;) {
    const heard = await phone.next();
    assert.notEqual(heard.type, "closed");
    if (heard.type === "answer") return heard.done;
  }
}

const knownOf = async ({ access }: Desk) =>
  (await access.view()).phones.map(({ tailscale }) => tailscale);

void test("Settings hears whether this computer has a Tailscale address, also with Phone access off", async () => {
  const desk = await deskOn();
  assert.equal((await desk.access.view()).tailscale, false);
  desk.addresses = [HERE, THERE];
  assert.equal((await desk.access.view()).tailscale, true);
});

void test("a phone has the address once it says that it keeps it, and not as it is told", () =>
  at([HERE, THERE], async (desk) => {
    const { phone, invite } = await paired(desk, PHONE);
    assert.deepEqual(await knownOf(desk), ["notYet"]);
    const told = desk.told();
    assert.equal(await confirms(phone, { hosts: [HERE, THERE], port: invite.port }), true);
    assert.deepEqual(await knownOf(desk), ["kept"]);
    assert.equal(desk.told(), told + 1, "Settings reads again");
    // It says so on each connection, and nothing is new then.
    assert.equal(await confirms(phone, { hosts: [HERE, THERE], port: invite.port }), true);
    assert.equal(desk.told(), told + 1);
    await desk.access.quit();
    const next = await opens([HERE, THERE], desk.data);
    await next.access.start();
    assert.deepEqual(await knownOf(next), ["kept"], "A restart forgets nothing");
  }));

void test("what a phone keeps is known while Tailscale is off here, and is of one account", () =>
  at([HERE], async (desk) => {
    const { phone, invite } = await paired(desk, PHONE);
    assert.deepEqual(await knownOf(desk), ["notYet"]);
    desk.addresses = [HERE, THERE];
    assert.deepEqual(await knownOf(desk), ["notYet"]);
    await confirms(phone, { hosts: [HERE, THERE], port: invite.port });
    assert.deepEqual(await knownOf(desk), ["kept"]);
    desk.addresses = [HERE];
    assert.deepEqual(await knownOf(desk), ["kept"]);
    desk.addresses = [HERE, ELSEWHERE];
    assert.deepEqual(await knownOf(desk), ["notYet"]);
    await desk.access.turn(false);
    desk.addresses = [HERE, THERE];
    assert.deepEqual(await knownOf(desk), ["kept"], "With Phone access off it is no other");
  }));

void test("a phone speaks for itself alone, of addresses alone, and the page for none", () =>
  at([HERE, THERE], async (desk) => {
    const { phone: other } = await paired(desk, "Rana’s tablet");
    const { phone, invite } = await paired(desk, PHONE);
    const { port } = invite;
    for (const input of [null, {}, { hosts: [], port }, { hosts: ["example.com"], port }])
      assert.equal(await confirms(phone, input), false, JSON.stringify(input));
    // A phone that keeps the address at home alone has no way over Tailscale.
    assert.equal(await confirms(phone, { hosts: [HERE], port }), true);
    assert.deepEqual(await knownOf(desk), ["notYet", "notYet"]);
    await confirms(phone, { hosts: [THERE], port });
    const { phones } = await desk.access.view();
    assert.deepEqual(
      new Map(phones.map(({ name, tailscale }) => [name, tailscale])),
      new Map([
        ["Rana’s tablet", "notYet"],
        [PHONE, "kept"],
      ]),
    );
    await assert.rejects(desk.access.confirmPlace({ hosts: [THERE], port }, THE_PAGE));
    other.leave();
  }));

void test("a connected phone hears of a new address as soon as Settings looks", async () => {
  // No look of the clock's own comes in this test.
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    await at([HERE], async (desk) => {
      const { phone } = await paired(desk, PHONE);
      desk.addresses = [HERE, "::1"];
      await desk.access.view();
      const heard = await hearsPast("list", phone);
      assert.ok(heard.type === "pair" && heard.state === "allowed");
      assert.deepEqual(heard.hosts, [HERE, "::1"]);
    });
  } finally {
    mock.timers.reset();
  }
});

void test("a phone removed as Settings reads is left out, and the others are shown", () =>
  at([HERE, THERE], async (desk) => {
    await paired(desk, "Lost phone");
    await paired(desk, PHONE);
    const lost = (await desk.access.view()).phones.find(({ name }) => name === "Lost phone");
    let removed: Promise<void> | undefined;
    // The addresses are read after the list of the phones, and before what is known of each.
    Object.defineProperty(desk, "addresses", {
      get: () => {
        removed ??= desk.workspace(removePhone(Number(lost?.id)));
        return [HERE, THERE];
      },
    });
    const { phones } = await desk.access.view();
    await removed;
    assert.deepEqual(
      phones.map(({ name }) => name),
      [PHONE],
    );
  }));

/** The record itself over the store of `desk`, with two phones the person allowed. */
async function record(desk: Desk) {
  const [data, file] = [desk.data, join(desk.data, PHONE_TAILSCALE_FILE)];
  const faults: unknown[] = [];
  const begin = (workspace = desk.workspace) =>
    new PhoneTailscale({
      data,
      workspace,
      changed: () => undefined,
      failed: (error) => faults.push(error),
    });
  const pairs = (seed: number) =>
    desk.workspace(pairPhone({ name: PHONE, publicKey: new Uint8Array(32).fill(seed) }));
  const [one, other] = [await pairs(1), await pairs(2)];
  const keyOf = async (id: number) =>
    Buffer.from(await desk.workspace(keyOfPhone(id))).toString("base64url");
  const keys = { one: await keyOf(one), other: await keyOf(other) };
  const inFile = () => readFileSync(file, "utf8");
  return { file, faults, begin, one, other, keys, inFile };
}

const PLACE = { hosts: [HERE, THERE], port: 23_456 };

void test("a phone that came over Tailscale once is known to, also after it came home", async () => {
  const { begin, one, other } = await record(await deskOn());
  const known = begin();
  await known.heard(one, PLACE, true);
  assert.equal(await known.of(one, PLACE), "came");
  assert.equal(await known.of(other, PLACE), "notYet");
  await known.heard(one, PLACE, false);
  assert.equal(await begin().of(one, PLACE), "came", "A restart forgets nothing");
  // Another address is that of another account, which the phone may not be in.
  const moved = { ...PLACE, hosts: [HERE, ELSEWHERE] };
  assert.equal(await known.of(one, moved), "notYet");
  await known.heard(one, moved, false);
  assert.equal(await known.of(one, moved), "kept");
  assert.equal(await known.of(one, { ...moved, port: 23_457 }), "notYet");
});

void test("nothing is left of the last phone that goes, also of a write that broke off", async () => {
  const desk = await deskOn();
  const { begin, one, keys, file, faults, inFile } = await record(desk);
  const known = begin();
  await known.heard(one, PLACE, false);
  // The app ended between its two steps of a write.
  writeFileSync(`${file}.next`, inFile());
  assert.ok(inFile().includes(keys.one));
  await desk.workspace(removePhone(one));
  await known.sweep();
  assert.deepEqual([existsSync(file), existsSync(`${file}.next`)], [false, false]);
  assert.deepEqual(faults, []);
});

void test("a removed phone goes from the file also as another one is noted", async () => {
  const desk = await deskOn();
  const { begin, one, other, keys, inFile } = await record(desk);
  let held = Promise.resolve();
  const known = begin(async (effect) => {
    await held;
    return desk.workspace(effect);
  });
  await known.heard(one, PLACE, false);
  await desk.workspace(removePhone(one));
  const { promise, resolve } = Promise.withResolvers<void>();
  held = promise;
  const swept = known.sweep();
  held = Promise.resolve();
  const noted = known.heard(other, PLACE, false);
  // The same look in the store, begun later, has ended by then.
  await Promise.race([noted, desk.workspace(keyOfPhone(other)).then(() => setImmediate())]);
  resolve();
  await Promise.all([swept, noted]);
  assert.ok(inFile().includes(keys.other));
  assert.ok(!inFile().includes(keys.one), "The removed phone is still in the file");
});

void test("a write that failed is tried again with the phone's next word", async () => {
  const { begin, one, keys, file, faults, inFile } = await record(await deskOn());
  const known = begin();
  // A folder where the file is written first.
  mkdirSync(`${file}.next`);
  await known.heard(one, PLACE, false);
  assert.equal(faults.length, 1);
  assert.equal(await known.of(one, PLACE), "kept");
  rmdirSync(`${file}.next`);
  await known.heard(one, PLACE, false);
  assert.ok(inFile().includes(keys.one));
  assert.equal(faults.length, 1);
});

void test("a damaged file is said to the log, and is written anew", async () => {
  const { begin, one, file, faults, inFile } = await record(await deskOn());
  writeFileSync(file, "no longer JSON");
  const known = begin();
  assert.equal(faults.length, 1);
  assert.equal(await known.of(one, PLACE), "notYet");
  await known.heard(one, PLACE, false);
  assert.equal(await begin().of(one, PLACE), "kept");
  assert.ok(!inFile().includes("no longer"));
  assert.equal(faults.length, 1);
});

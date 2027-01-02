// What Settings' Phones hears of Tailscale: whether this computer has it on, and of each phone
// whether it was told the address and whether it ever came that way. The network is the tests' own
// (tailscale-here.ts). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { Invite } from "@applycalm/core/phone-link/invite";
import { PHONE_TAILSCALE_FILE } from "../../src/main/phone-tailscale.ts";
import { scriptedPhone, type ScriptedPhone } from "../scripted-phone.ts";
import {
  OTHER_TAILSCALE,
  OVER_TAILSCALE,
  standInForTailscale,
  TAILSCALE_HERE,
} from "../tailscale-here.ts";
import { type Desk, deskOn, HERE, isAllowed, paired } from "./phone-desk.ts";

standInForTailscale();

/** Runs `body` with Phone access on at `addresses`, and with no fault of the app's own. */
async function at(addresses: readonly string[], body: (desk: Desk) => Promise<void>) {
  const desk = await deskOn();
  desk.addresses = addresses;
  await desk.access.turn(true);
  await body(desk);
  assert.deepEqual(desk.faults, []);
  await desk.access.quit();
}

/** This computer has `addresses` from now on, as Phone access begins again. */
async function moves(desk: Desk, addresses: readonly string[]): Promise<void> {
  await desk.access.turn(false);
  desk.addresses = addresses;
  await desk.access.turn(true);
}

const knownOf = async ({ access }: Desk) =>
  (await access.view()).phones.map(({ tailscale }) => tailscale);

/** The phone calls again at `host`, is let in and leaves. */
async function comes(desk: Desk, { invite, phone }: Pair, host: string = HERE): Promise<void> {
  const again = scriptedPhone({ ...invite, hosts: [host] }, phone.own);
  assert.deepEqual(await again.next(), { type: "opened" });
  await isAllowed(again);
  again.leave();
  await desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
}
interface Pair {
  readonly invite: Invite;
  readonly phone: ScriptedPhone;
}

void test("Settings hears whether this computer has a Tailscale address, also with Phone access off", async () => {
  const desk = await deskOn();
  assert.equal((await desk.access.view()).tailscale, false);
  desk.addresses = [HERE, TAILSCALE_HERE];
  assert.equal((await desk.access.view()).tailscale, true);
});

void test("a phone that connects at home is told the address, and is known to come that way once it did", () =>
  at([HERE, TAILSCALE_HERE], async (desk) => {
    const pair = await paired(desk, "Rana’s phone");
    assert.deepEqual(pair.invite.hosts, [HERE, TAILSCALE_HERE]);
    assert.deepEqual(await knownOf(desk), ["told"]);
    await comes(desk, pair, OVER_TAILSCALE);
    assert.deepEqual(await knownOf(desk), ["came"]);
    // At home it takes the nearer way, which says nothing of the other one.
    await comes(desk, pair);
    assert.deepEqual(await knownOf(desk), ["came"]);
    await desk.access.quit();
    const next = await deskOn(desk.data);
    next.addresses = [HERE, TAILSCALE_HERE];
    await next.access.start();
    assert.deepEqual(await knownOf(next), ["came"], "A restart forgets nothing");
  }));

void test("a phone from before Tailscale was on has to come home once", () =>
  at([HERE], async (desk) => {
    const pair = await paired(desk, "Rana’s phone");
    assert.deepEqual(await knownOf(desk), [null], "There is no address to tell");
    await moves(desk, [HERE, TAILSCALE_HERE]);
    assert.deepEqual(await knownOf(desk), ["notYet"]);
    await comes(desk, pair);
    assert.deepEqual(await knownOf(desk), ["told"]);
    // While Tailscale is off here the phone keeps what it was told (kept-after.ts).
    await moves(desk, [HERE]);
    await comes(desk, pair);
    assert.deepEqual(await knownOf(desk), [null]);
    await moves(desk, [HERE, TAILSCALE_HERE]);
    assert.deepEqual(await knownOf(desk), ["told"]);
  }));

void test("with another Tailscale account here, a phone that came by the old one has to start over", () =>
  at([HERE, TAILSCALE_HERE], async (desk) => {
    const pair = await paired(desk, "Rana’s phone");
    await comes(desk, pair, OVER_TAILSCALE);
    await moves(desk, [HERE, OTHER_TAILSCALE]);
    assert.deepEqual(await knownOf(desk), ["notYet"]);
    await comes(desk, pair);
    assert.deepEqual(await knownOf(desk), ["told"]);
  }));

void test("nothing of a removed phone is kept", { timeout: 20_000 }, () =>
  at([HERE, TAILSCALE_HERE], async (desk) => {
    await paired(desk, "Rana’s phone");
    const file = join(desk.data, PHONE_TAILSCALE_FILE);
    assert.ok(existsSync(file));
    const [row] = (await desk.access.view()).phones;
    await desk.access.remove(Number(row?.id));
    // Remove does not wait for it, as it cuts the phone off first.
    while (existsSync(file)) await setImmediate();
  }),
);

void test("a phone connects also where the file can't be written, and a damaged one is written anew", async () => {
  const desk = await deskOn();
  const file = join(desk.data, PHONE_TAILSCALE_FILE);
  writeFileSync(file, "no longer JSON");
  // A folder where the file is written first.
  const inTheWay = `${file}.next`;
  mkdirSync(inTheWay);
  desk.addresses = [HERE, TAILSCALE_HERE];
  await desk.access.turn(true);
  const pair = await paired(desk, "Rana’s phone");
  assert.deepEqual(await knownOf(desk), ["told"]);
  assert.equal(desk.faults.length, 1, "The log says that the file could not be written");
  rmdirSync(inTheWay);
  await comes(desk, pair, OVER_TAILSCALE);
  const next = await deskOn(desk.data);
  await desk.access.quit();
  next.addresses = [HERE, TAILSCALE_HERE];
  await next.access.start();
  assert.deepEqual(await knownOf(next), ["came"]);
  assert.deepEqual(next.faults, []);
});

// Phone access from end to end inside the main process: a scripted phone on a real socket, a real
// workspace and real settings. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { once } from "node:events";
import { join } from "node:path";
import { mock, test } from "node:test";
import { type Invite, readInvite } from "@applycalm/core/phone-link/invite";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { PhoneAccess } from "../../src/main/phone-access.ts";
import { PHONE_KEY_FILE } from "../../src/main/phone-key.ts";
import { STRANGER_MS } from "../../src/main/phone-listener.ts";
import { readSettings, settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import type { PairingShown } from "../../src/shared/phones.ts";
import { scriptedPhone } from "../scripted-phone.ts";
import { testFolder } from "./folder.ts";

const root = testFolder("phone-access");
const HERE = "127.0.0.1";

interface Desk {
  readonly access: PhoneAccess;
  readonly data: string;
  readonly workspace: Workspace;
  readonly faults: unknown[];
  /** The view once `fits` says it is the one looked for. */
  readonly until: <T>(
    fits: (view: Awaited<ReturnType<PhoneAccess["view"]>>) => T | undefined,
  ) => Promise<T>;
  addresses: readonly string[];
}

/** One start of the app on the folder `data`. */
async function deskOn(data = mkdtempSync(join(root, "data-"))): Promise<Desk> {
  const file = join(data, "settings.json");
  const { settings } = await readSettings(file, ["en"]);
  const workspace = openWorkspace(join(data, "workspace"));
  const faults: unknown[] = [];
  let news = Promise.withResolvers<void>();
  const access = new PhoneAccess({
    data,
    workspace,
    settings: settingsKeeper(file, settings),
    addresses: () => desk.addresses,
    changed: () => {
      news.resolve();
      news = Promise.withResolvers();
    },
    failed: (error) => faults.push(error),
  });
  const desk: Desk = {
    access,
    data,
    workspace,
    faults,
    addresses: [HERE],
    until: async (fits) => {
      for (;;) {
        const { promise } = news;
        const found = fits(await access.view());
        if (found !== undefined) return found;
        await promise;
      }
    },
  };
  return desk;
}

/** Runs `body` with Phone access on, and quits after it. */
async function withPhones(body: (desk: Desk) => Promise<void>): Promise<void> {
  const desk = await deskOn();
  try {
    await desk.access.turn(true);
    await body(desk);
    assert.deepEqual(desk.faults, []);
  } finally {
    await desk.access.quit();
  }
}

const shows =
  (state: PairingShown["state"]) =>
  ({ pairing }: { readonly pairing: PairingShown | null }) =>
    pairing?.state === state ? pairing : undefined;

async function newInvite({ access, until }: Desk): Promise<Invite> {
  await access.showCode();
  const shown = await until(shows("code"));
  assert.ok("text" in shown);
  const invite = readInvite(shown.text);
  assert.ok(invite !== undefined);
  return invite;
}

async function asking({ until }: Desk) {
  const shown = await until(shows("asking"));
  assert.ok("ask" in shown);
  return shown;
}

/** Pairs a phone called `name`, up to where the person has pressed Allow and it heard so. */
async function paired(desk: Desk, name: string) {
  const invite = await newInvite(desk);
  const phone = scriptedPhone(invite);
  assert.deepEqual(await phone.next(), { type: "opened" });
  await phone.ask(name);
  const { ask, ...question } = await asking(desk);
  const { digits } = question;
  assert.deepEqual(question, { state: "asking", name, digits });
  assert.deepEqual(await phone.next(), { type: "pair", state: "waiting", digits });
  await desk.access.answer(ask, true);
  const place = { hosts: invite.hosts, port: invite.port };
  assert.deepEqual(await phone.next(), { type: "pair", state: "allowed", ...place });
  return { phone, invite };
}

const REFUSED = { type: "pair", state: "refused" };
const isRefused = async (phone: ReturnType<typeof scriptedPhone>) => {
  assert.deepEqual(await phone.next(), REFUSED);
  assert.deepEqual(await phone.next(), { type: "closed" });
};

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
    assert.deepEqual(await again.next(), {
      type: "pair",
      state: "allowed",
      hosts: invite.hosts,
      port: invite.port,
    });
    assert.deepEqual(await phone.next(), { type: "closed" });
    assert.equal((await desk.access.view()).phones[0]?.here, true);
    again.leave();
    await desk.until(({ phones }) => (phones[0]?.here === false ? true : undefined));
  }));

void test("an allowed phone hears at once that a call does nothing yet", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    await phone.send({ type: "call", id: 4, name: "getJob", input: "1" });
    assert.deepEqual(await phone.next(), { type: "answer", id: 4, done: false });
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
  await desk.access.turn(true);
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
  const heard = await again.next();
  assert.ok(heard.type === "pair" && heard.state === "allowed");
  assert.equal(heard.port, invite.port);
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

void test("On works after an Off that could not be saved", async () => {
  const desk = await deskOn();
  await desk.access.turn(true);
  // A folder where the settings are written first.
  const inTheWay = join(desk.data, "settings.json.next");
  mkdirSync(inTheWay);
  const off = desk.until(({ access }) => (access.state === "off" ? true : undefined));
  await assert.rejects(desk.access.turn(false));
  await off;
  rmdirSync(inTheWay);
  await desk.access.turn(true);
  assert.deepEqual((await desk.access.view()).access, { state: "on" });
  await desk.access.quit();
});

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
    const other = createServer();
    other.listen(port, HERE);
    await once(other, "listening");
    await desk.access.turn(true);
    assert.deepEqual((await desk.access.view()).access, { state: "portTaken", port });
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

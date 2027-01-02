// The keys by which this computer and its phones find each other at ApplyCalm's own server: how long
// one lasts, and what happens where the file with them cannot be read or written (phone-away.ts).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mock, test } from "node:test";
import { removePhone } from "@applycalm/core/paired-devices";
import { MEET_CLOSED } from "@applycalm/server-contract/meeting";
import { Redacted } from "effect";
import { LOOK_MS } from "../../src/main/phone-access.ts";
import { KEY_LASTS_MS, PhoneMeeting } from "../../src/main/phone-meeting.ts";
import { PHONE_MEETING_FILE } from "../../src/main/phone-meeting-file.ts";
import { callsFrom, endsFor, keeps, welcomed } from "../phone-at-server.ts";
import { hearsPast, inTime, scriptedPhone } from "../scripted-phone.ts";
import { type At, atServer, away, holdClock, later, near, VERSION } from "./phone-away.ts";
import { type Desk, paired } from "./phone-desk.ts";

const textOf = ({ meet }: Awaited<ReturnType<typeof welcomed>>): string => {
  assert.ok(meet !== undefined && meet !== null, "The phone was offered no key");
  return Redacted.value(meet);
};

void test("a key lasts a day, and the one before works until the phone has the next one", () =>
  atServer(async (at) => {
    const { desk, place } = at;
    const { phone, invite, own, key, allowed } = await away(at);
    assert.equal(textOf(allowed), key);
    const next = await place.computer();
    assert.equal(next.forPhone, key);
    const file = join(desk.data, PHONE_MEETING_FILE);
    const old = readFileSync(file, "utf8").replace(
      /"at":(\d+)/u,
      (_, when: string) => `"at":${Number(when) - KEY_LASTS_MS}`,
    );
    await desk.access.turn(false);
    await endsFor(phone);
    writeFileSync(file, old);
    await desk.access.turn(true);
    await place.computer();
    const again = callsFrom(place, { key, own, invite });
    assert.deepEqual(await again.next(), { type: "opened" });
    const { meet } = await welcomed(again);
    assert.equal((await place.computer()).forPhone, key, "The old key has to work until then");
    const fresh = await keeps(again, meet);
    assert.notEqual(fresh, key);
    assert.equal((await place.computer()).forPhone, fresh);
    assert.deepEqual(await callsFrom(place, { key, own, invite }).next(), { type: "closed" });
    assert.ok(!readFileSync(file, "utf8").includes(key));
  }));

void test("a key nobody answered for is as old as its offer, so no copy from before a day opens a thing", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    await atServer(async ({ desk }) => {
      const { phone, invite } = await paired(desk, "Rana’s phone");
      await desk.access.throughServer(true);
      const first = textOf(await welcomed(phone));
      const comes = async () => {
        const again = scriptedPhone(invite, phone.own);
        assert.deepEqual(await again.next(), { type: "opened" });
        return { again, heard: await welcomed(again) };
      };
      // The phone is an app from before the server, or its yes got lost.
      later(KEY_LASTS_MS - 1);
      const { again, heard } = await comes();
      assert.equal(textOf(heard), first);
      assert.equal(await keeps(again, heard.meet), first);
      later(1);
      const next = await comes();
      const second = textOf(next.heard);
      assert.notEqual(second, first, "It lasts no day longer than its offer");
      later(KEY_LASTS_MS);
      assert.notEqual(textOf((await comes()).heard), second, "Nobody said yes to it for a day");
    });
  } finally {
    mock.timers.reset();
  }
});

void test("the key of a phone removed since this computer last waited goes too", () =>
  atServer(async ({ desk, place }) => {
    await near(desk);
    const file = join(desk.data, PHONE_MEETING_FILE);
    const { data, workspace } = desk;
    // As after a start of the app with Phone access off.
    const next = new PhoneMeeting({
      data,
      workspace,
      server: { address: place.address, version: VERSION },
      wanted: () => true,
      changed: () => assert.fail("Settings shows nothing of it"),
      meet: () => assert.fail("Nothing waits at the server"),
      failed: (error) => assert.fail(String(error)),
    });
    await next.sweep();
    assert.ok(existsSync(file));
    const [row] = (await desk.access.view()).phones;
    assert.equal(await next.knows(Number(row?.id)), true, "It is known, though nothing waits");
    await workspace(removePhone(Number(row?.id)));
    assert.equal(await next.knows(Number(row?.id)), undefined);
    await next.sweep();
    assert.equal(existsSync(file), false);
  }));

void test("Settings is told once a phone that had trouble at the server is removed", () =>
  atServer(async ({ desk, place }) => {
    await near(desk);
    await place.computer();
    await desk.access.turn(false);
    const { data, workspace } = desk;
    const replaced = Promise.withResolvers<void>();
    let told = 0;
    const meeting = new PhoneMeeting({
      data,
      workspace,
      server: { address: place.address, version: VERSION },
      wanted: () => true,
      changed: () => {
        told += 1;
        if (meeting.trouble === "replaced") replaced.resolve();
      },
      meet: () => assert.fail("No phone comes"),
      failed: (error) => assert.fail(String(error)),
    });
    try {
      await meeting.start();
      (await place.computer()).socket.close(MEET_CLOSED.replaced);
      await inTime(replaced.promise);
      told = 0;
      const [row] = (await desk.access.view()).phones;
      await workspace(removePhone(Number(row?.id)));
      await meeting.sweep();
      assert.deepEqual([meeting.trouble, told], [undefined, 1]);
    } finally {
      meeting.stop();
    }
  }));

void test("a key from when the clock was ahead is replaced, as nothing tells how old it is", () =>
  atServer(async ({ desk, place }) => {
    const { invite, own, key } = await near(desk);
    await place.computer();
    mock.timers.enable({ apis: ["Date"], now: Date.now() - KEY_LASTS_MS });
    try {
      const home = scriptedPhone(invite, own);
      assert.deepEqual(await home.next(), { type: "opened" });
      assert.notEqual(await keeps(home, (await welcomed(home)).meet), key);
    } finally {
      mock.timers.reset();
    }
  }));

void test("a phone that names another key than the one it was offered changes nothing", () =>
  atServer(async ({ desk, place }) => {
    const { phone } = await paired(desk, "Rana’s phone");
    await desk.access.throughServer(true);
    const { meet } = await welcomed(phone);
    await phone.send({ type: "meetKept", key: Redacted.make("k".repeat(43)) });
    await phone.send({ type: "call", id: 1, name: "getJob", input: "42" });
    assert.deepEqual(await hearsPast("list", phone), { type: "answer", id: 1, done: false });
    assert.equal(place.waiting(), 0);
    assert.equal((await keeps(phone, meet)).length, 43);
    await place.computer();
  }));

/** Keeps the computer from writing its keys, until what this answers is called. */
function blocksKeys(desk: Desk): () => void {
  // The new file is written beside its place first, and nothing can be written over a folder.
  const next = join(desk.data, `${PHONE_MEETING_FILE}.next`);
  mkdirSync(next);
  return () => rmdirSync(next);
}

void test("keys that cannot be written keep no phone out at home, and the one it has stays good", () =>
  atServer(async ({ desk, place }) => {
    const { invite, own, key } = await near(desk);
    await place.computer();
    mock.timers.enable({ apis: ["Date"], now: Date.now() + KEY_LASTS_MS });
    try {
      const letGo = blocksKeys(desk);
      const home = scriptedPhone(invite, own);
      assert.deepEqual(await home.next(), { type: "opened" });
      assert.equal(textOf(await welcomed(home)), key);
      assert.equal(desk.faults.splice(0).length, 1);
      letGo();
    } finally {
      mock.timers.reset();
    }
  }));

void test("a key the computer could not keep is not said to be kept, and the phone stays connected", () =>
  atServer(async ({ desk }) => {
    const { phone } = await paired(desk, "Rana’s phone");
    await desk.access.throughServer(true);
    const { meet } = await welcomed(phone);
    assert.ok(meet !== undefined && meet !== null);
    const letGo = blocksKeys(desk);
    await phone.send({ type: "meetKept", key: meet });
    await phone.send({ type: "call", id: 1, name: "getJob", input: "42" });
    assert.deepEqual(await hearsPast("list", phone), { type: "answer", id: 1, done: false });
    assert.equal(desk.faults.splice(0).length, 1);
    letGo();
    await keeps(phone, meet);
  }));

void test("keys that cannot be read for a while are read again, and none is lost", async () => {
  holdClock();
  try {
    await atServer(async ({ desk, place }) => {
      const { key } = await near(desk);
      await place.computer();
      await desk.access.turn(false);
      const file = join(desk.data, PHONE_MEETING_FILE);
      renameSync(file, `${file}.away`);
      mkdirSync(file);
      await desk.access.turn(true);
      later(LOOK_MS);
      // A phone at home connects meanwhile, and gets no other key.
      const other = await paired(desk, "Omar’s phone");
      const omar = scriptedPhone(other.invite, other.phone.own);
      assert.deepEqual(await omar.next(), { type: "opened" });
      // Nothing is said of a key, as "none" would make the phone forget a good one.
      assert.equal((await welcomed(omar)).meet, undefined);
      assert.equal(desk.faults.splice(0).length, 1, "It is said once, and not at each look");
      const unread = await desk.access.view();
      assert.deepEqual(unread.away, { choice: "on", trouble: "unread" });
      assert.deepEqual(new Set(unread.phones.map((phone) => phone.away)), new Set([null]));
      rmdirSync(file);
      renameSync(`${file}.away`, file);
      later(LOOK_MS);
      assert.equal((await place.computer()).forPhone, key);
      await keeps(omar, (await welcomed(omar)).meet);
    });
  } finally {
    mock.timers.reset();
  }
});

void test("a key whose save ends after the way was turned off opens nothing", () =>
  atServer(async ({ desk, place }) => {
    const { phone, invite } = await paired(desk, "Rana’s phone");
    await desk.access.throughServer(true);
    const { meet } = await welcomed(phone);
    assert.ok(meet !== undefined && meet !== null);
    // The computer looks up which phone it is before it saves, and that waits here.
    const letGo = desk.holdWorkspace();
    await phone.send({ type: "meetKept", key: meet });
    // By the time another caller is through, the message has reached the computer too.
    assert.deepEqual(await scriptedPhone(invite).next(), { type: "opened" });
    const off = desk.access.throughServer(false);
    letGo();
    await off;
    // So is one that came to wait at the server, once a later caller is through there.
    await endsFor(callsFrom(place, { own: phone.own, invite, key: "nobody" }));
    assert.equal(place.waiting(), 0);
  }));

/** What the way through the server is after an Off that failed, once this computer looked again. */
async function staysOff({ desk, place }: At, { invite, own }: Awaited<ReturnType<typeof near>>) {
  later(LOOK_MS);
  // Phone access is on already, so this only waits for that look.
  await desk.access.turn(true);
  const home = scriptedPhone(invite, own);
  assert.deepEqual(await home.next(), { type: "opened" });
  assert.equal((await welcomed(home)).meet, null);
  await endsFor(callsFrom(place, { own, invite, key: "nobody" }));
  assert.equal(place.waiting(), 0);
  return home;
}

void test("an Off holds though its keys cannot be deleted, and On brings none of them back", async () => {
  holdClock();
  try {
    await atServer(async (at) => {
      const { desk, place } = at;
      const phone = await near(desk);
      await place.computer();
      const file = join(desk.data, PHONE_MEETING_FILE);
      const old = readFileSync(file, "utf8");
      const letGo = blocksKeys(desk);
      await assert.rejects(desk.access.throughServer(false));
      writeFileSync(file, old);
      const home = await staysOff(at, phone);
      await assert.rejects(desk.access.throughServer(true), "Its old keys would come back");
      await staysOff(at, phone);
      letGo();
      home.leave();
      writeFileSync(file, old);
      const again = await staysOff(at, phone);
      await desk.access.throughServer(true);
      assert.notEqual(await keeps(again, (await welcomed(again)).meet), phone.key);
    });
  } finally {
    mock.timers.reset();
  }
});

void test("an Off that cannot be saved holds until the person turns it on again", async () => {
  holdClock();
  try {
    await atServer(async (at) => {
      const { desk, place } = at;
      const phone = await near(desk);
      await place.computer();
      // A folder where the settings are written first.
      mkdirSync(join(desk.data, "settings.json.next"));
      await assert.rejects(desk.access.throughServer(false));
      const home = await staysOff(at, phone);
      assert.deepEqual((await desk.access.view()).away, { choice: "offNotSaved" });
      // The file says On already, so this needs no save.
      await desk.access.throughServer(true);
      assert.deepEqual((await desk.access.view()).away, { choice: "on" });
      assert.notEqual(await keeps(home, (await welcomed(home)).meet), phone.key);
      await place.computer();
    });
  } finally {
    mock.timers.reset();
  }
});

void test("a damaged file of keys is said once, and the phone gets a new key", () =>
  atServer(async ({ desk, place }) => {
    const { phone, invite, own, key } = await near(desk);
    await place.computer();
    await desk.access.turn(false);
    await endsFor(phone);
    writeFileSync(join(desk.data, PHONE_MEETING_FILE), "{");
    await desk.access.turn(true);
    assert.equal(desk.faults.splice(0).length, 1);
    const again = scriptedPhone(invite, own);
    assert.deepEqual(await again.next(), { type: "opened" });
    const fresh = await keeps(again, (await welcomed(again)).meet);
    assert.notEqual(fresh, key);
    assert.equal((await place.computer()).forPhone, fresh);
  }));

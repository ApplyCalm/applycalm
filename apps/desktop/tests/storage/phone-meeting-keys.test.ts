// The keys by which this computer and its phones find each other at ApplyCalm's own server: how long
// one lasts, and what happens where the file with them cannot be read or written (phone-away.ts).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mock, test } from "node:test";
import { removePhone } from "@applycalm/core/paired-devices";
import { Redacted } from "effect";
import { LOOK_MS } from "../../src/main/phone-access.ts";
import { KEY_LASTS_MS, PhoneMeeting } from "../../src/main/phone-meeting.ts";
import { PHONE_MEETING_FILE } from "../../src/main/phone-meeting-file.ts";
import { meetingPlace } from "../meeting-place.ts";
import { hearsPast, scriptedPhone } from "../scripted-phone.ts";
import {
  atServer,
  away,
  callsFrom,
  endsFor,
  holdClock,
  keeps,
  later,
  near,
  VERSION,
  welcomed,
} from "./phone-away.ts";
import { type Desk, paired, withPhones } from "./phone-desk.ts";

void test("a key lasts a day, and the one before works until the phone has the next one", () =>
  atServer(async (at) => {
    const { desk, place } = at;
    const { phone, invite, own, key, allowed } = await away(at);
    assert.ok(allowed.meet !== undefined && Redacted.value(allowed.meet) === key);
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
      meet: () => assert.fail("Nothing waits at the server"),
      failed: (error) => assert.fail(String(error)),
    });
    await next.sweep();
    assert.ok(existsSync(file));
    const [row] = (await desk.access.view()).phones;
    await workspace(removePhone(Number(row?.id)));
    await next.sweep();
    assert.equal(existsSync(file), false);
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
      const { meet } = await welcomed(home);
      assert.ok(meet !== undefined && Redacted.value(meet) === key);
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
    assert.ok(meet !== undefined);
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
      assert.equal(desk.faults.splice(0).length, 1, "It is said once, and not at each look");
      rmdirSync(file);
      renameSync(`${file}.away`, file);
      later(LOOK_MS);
      assert.equal((await place.computer()).forPhone, key);
      other.phone.leave();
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
    assert.ok(meet !== undefined);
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

void test("a file of keys that cannot be read is said once, and the phone gets a new key", async () => {
  const place = await meetingPlace();
  try {
    await withPhones(
      async (desk) => {
        writeFileSync(join(desk.data, PHONE_MEETING_FILE), "{");
        await desk.access.throughServer(true);
        assert.equal(desk.faults.splice(0).length, 1);
        const { key } = await near(desk);
        assert.equal((await place.computer()).forPhone, key);
      },
      { address: place.address, version: VERSION },
    );
  } finally {
    await place.close();
  }
});

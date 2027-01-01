// The phones the person allowed (ARCHITECTURE §7). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import {
  findPhone,
  forgetPhones,
  keyOfPhone,
  listPhones,
  nameOfPhone,
  pairPhone,
  PhoneNotFound,
  removePhone,
  renamePhone,
  sawPhone,
  stillPaired,
} from "../src/paired-devices.ts";
import { atTime, failure, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const RANA = { name: "Rana’s phone", publicKey: new Uint8Array(32).fill(1) };
const OLD = { name: "هاتف رنا القديم", publicKey: new Uint8Array(32).fill(2) };
const STRANGER = new Uint8Array(32).fill(3);

void test("a phone the person allowed is known by its key, and no other key is", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, pairPhone(RANA));
    assert.deepEqual(await inStore(folder, findPhone(RANA.publicKey)), { id, removed: false });
    assert.equal(await inStore(folder, findPhone(STRANGER)), undefined);
    assert.equal(await inStore(folder, findPhone(new Uint8Array())), undefined);
    assert.deepEqual(await inStore(folder, listPhones), [
      { id, name: "Rana’s phone", lastSeenAt: iso(NOW) },
    ]);
  }));

void test("the key of an allowed phone is the one it was let in with, and no other phone has one", () =>
  inFolder(async (folder) => {
    const rana = await atTime(folder, NOW, pairPhone(RANA));
    const old = await atTime(folder, NOW, pairPhone(OLD));
    assert.deepEqual(new Uint8Array(await inStore(folder, keyOfPhone(old))), OLD.publicKey);
    await atTime(folder, NOW + MINUTE, removePhone(rana));
    for (const gone of [rana, 99])
      assert.ok((await failure(folder, keyOfPhone(gone))) instanceof PhoneNotFound);
  }));

void test("the phones are listed by the time each was last seen, the latest first", () =>
  inFolder(async (folder) => {
    const rana = await atTime(folder, NOW, pairPhone(RANA));
    const old = await atTime(folder, NOW + MINUTE, pairPhone(OLD));
    const ids = Effect.map(listPhones, (phones) => phones.map((phone) => phone.id));
    assert.deepEqual(await inStore(folder, ids), [old, rana]);
    await atTime(folder, NOW + 2 * MINUTE, sawPhone(rana));
    assert.deepEqual(await inStore(folder, ids), [rana, old]);
    const [first] = await inStore(folder, listPhones);
    assert.equal(first?.lastSeenAt, iso(NOW + 2 * MINUTE));
  }));

void test("a removed phone leaves the list, and its key never comes back", () =>
  inFolder(async (folder) => {
    const rana = await atTime(folder, NOW, pairPhone(RANA));
    const old = await atTime(folder, NOW, pairPhone(OLD));
    await atTime(folder, NOW + MINUTE, removePhone(rana));
    const removed = { id: rana, removed: true };
    assert.deepEqual(await inStore(folder, findPhone(RANA.publicKey)), removed);
    assert.deepEqual(await inStore(folder, Effect.all([rana, old, 99].map(stillPaired))), [
      false,
      true,
      false,
    ]);
    assert.deepEqual(
      (await inStore(folder, listPhones)).map((phone) => phone.id),
      [old],
    );
    // Neither its last sight, a second press nor another pairing brings it back.
    await atTime(folder, NOW + 2 * MINUTE, sawPhone(rana));
    await failure(folder, pairPhone(RANA));
    assert.deepEqual(await inStore(folder, findPhone(RANA.publicKey)), removed);
    assert.ok((await failure(folder, removePhone(rana))) instanceof PhoneNotFound);
    assert.ok((await failure(folder, removePhone(99))) instanceof PhoneNotFound);
  }));

void test("a new name reaches the phone that took it and no other, and its key and last sight stay", () =>
  inFolder(async (folder) => {
    const rana = await atTime(folder, NOW, pairPhone(RANA));
    const old = await atTime(folder, NOW, pairPhone(OLD));
    await atTime(folder, NOW + MINUTE, renamePhone(rana, "هاتف العمل"));
    assert.deepEqual(await inStore(folder, listPhones), [
      { id: old, name: OLD.name, lastSeenAt: iso(NOW) },
      { id: rana, name: "هاتف العمل", lastSeenAt: iso(NOW) },
    ]);
    assert.equal(await inStore(folder, nameOfPhone(rana)), "هاتف العمل");
    assert.deepEqual(await inStore(folder, findPhone(RANA.publicKey)), {
      id: rana,
      removed: false,
    });
  }));

void test("a phone that was removed or never paired takes no name", () =>
  inFolder(async (folder) => {
    const rana = await inStore(folder, pairPhone(RANA));
    await inStore(folder, removePhone(rana));
    for (const id of [rana, 99]) {
      assert.ok((await failure(folder, renamePhone(id, "New name"))) instanceof PhoneNotFound);
      assert.ok((await failure(folder, nameOfPhone(id))) instanceof PhoneNotFound);
    }
  }));

void test("a store that forgets its phones knows none of their keys", () =>
  inFolder(async (folder) => {
    await inStore(folder, pairPhone(RANA));
    const old = await inStore(folder, pairPhone(OLD));
    await inStore(folder, removePhone(old));
    await inStore(folder, forgetPhones);
    assert.equal(await inStore(folder, findPhone(OLD.publicKey)), undefined);
    assert.deepEqual(await inStore(folder, listPhones), []);
    assert.equal(await inStore(folder, findPhone(RANA.publicKey)), undefined);
  }));

import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import { inspect } from "node:util";
import { Redacted, Schema } from "effect";
import { MeetKey, phonesKey } from "../src/meeting.ts";

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest();
const read = Schema.decodeUnknownSync(MeetKey);

void test("the phone's key is a key too, and not the computer's", () => {
  const computers = read(randomBytes(32).toString("base64url"));
  const phones = Redacted.value(phonesKey(computers, sha256));
  assert.equal(Redacted.value(read(phones)), phones);
  assert.notEqual(phones, Redacted.value(computers));
});

void test("the phone's key never changes, as an app and the server of other versions share it", () => {
  // SHA-256 over 43 letters "a", worked out with openssl.
  const phones = phonesKey(read("a".repeat(43)), sha256);
  assert.equal(Redacted.value(phones), "ZtNPunH49FD35FWYhT5Tv8I7vRKQJ8uxMaL0_9eHjNA");
});

void test("no key shows in a log", () => {
  const computers = read("k".repeat(43));
  assert.ok(!(inspect(computers, { depth: 9 }) + JSON.stringify(computers)).includes("kkk"));
});

for (const text of [
  "",
  "k".repeat(42),
  "k".repeat(44),
  `${"k".repeat(42)}=`,
  `${"k".repeat(42)}\n`,
])
  void test(`${JSON.stringify(text)} is no key`, () => {
    assert.throws(() => read(text));
  });

import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { Redacted } from "effect";
import { KeptComputer } from "../../src/phone-side/kept.ts";
import { TestBox } from "./test-box.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";

const own = nodeCrypto.newKeyPair();
const computer = {
  ownKey: own.privateKey,
  key: Uint8Array.from(nodeCrypto.newKeyPair().publicKey),
  hosts: ["192.168.1.20", "10.0.0.4"],
  port: 47_100,
};

void test("the phone reads back the computer it kept, and nothing once it forgot it", async () => {
  const box = new TestBox();
  const kept = new KeptComputer(box);
  assert.equal(await kept.read(), undefined);
  await kept.write(computer);
  const read = await kept.read();
  assert(read !== undefined);
  assert.deepEqual(Redacted.value(read.ownKey), Uint8Array.from(Redacted.value(own.privateKey)));
  assert.deepEqual({ ...read, ownKey: undefined }, { ...computer, ownKey: undefined });
  await kept.forget();
  assert.equal(box.text, null);
});

void test("what the phone keeps is the keys and the address, and no more", async () => {
  const box = new TestBox();
  await new KeptComputer(box).write(computer);
  assert.deepEqual(Object.keys(JSON.parse(box.text ?? "")), ["ownKey", "key", "hosts", "port"]);
});

void test("something the phone cannot read is a failure that does not quote it", async () => {
  const box = new TestBox();
  for (const damaged of ["", "{}", '{"ownKey":"c2VjcmV0"}', "secret"]) {
    box.text = damaged;
    await assert.rejects(new KeptComputer(box).read(), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, "What the phone kept of its computer is damaged.");
      return !/secret|c2VjcmV0/.test(inspect(error, { depth: 9 }));
    });
  }
});

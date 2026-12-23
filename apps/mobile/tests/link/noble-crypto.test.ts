// The phone's X25519, SHA-256 and HMAC in the handshake the computer runs, checked against the same
// published vectors as the computer's own (packages/core/tests/phone-link). AES-GCM is Node's here.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { inspect } from "node:util";
import type { LinkCrypto } from "@applycalm/core/phone-link/crypto";
import { Redacted, Schema } from "effect";
import {
  answerHandshake,
  NOTHING,
  type Session,
  startHandshake,
} from "../../../../packages/core/src/phone-link/noise.ts";
import { testCrypto } from "./test-crypto.ts";

const Bytes = Schema.Uint8ArrayFromHex;
const Vectors = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({
      source: Schema.String,
      init_prologue: Bytes,
      init_static: Bytes,
      init_ephemeral: Bytes,
      init_remote_static: Bytes,
      resp_prologue: Bytes,
      resp_static: Bytes,
      resp_ephemeral: Bytes,
      messages: Schema.Array(Schema.Struct({ payload: Bytes, ciphertext: Bytes })),
    }),
  ),
);
const VECTORS = "../../../../packages/core/tests/phone-link/noise-ik-vectors.json";
const vectors = Schema.decodeUnknownSync(Vectors)(
  readFileSync(join(import.meta.dirname, VECTORS), "utf8"),
);

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const pairOf = (privateKey: Uint8Array) => testCrypto.keyPairOf(Redacted.make(privateKey));
/** A vector fixes the key each side draws for one connection, so this side draws that one. */
const drawing = (ephemeral: Uint8Array): LinkCrypto => ({
  ...testCrypto,
  newKeyPair: () => pairOf(ephemeral),
});

void test("the vectors of both sources are here", () => {
  assert.equal(vectors.length, 2);
});

for (const vector of vectors) {
  const [first, second, ...later] = vector.messages;
  void test(`the phone writes and reads each message of ${new URL(vector.source).pathname.split("/")[2]}'s vector`, async () => {
    assert(first !== undefined && second !== undefined && later.length >= 2);
    const own = pairOf(vector.init_static);
    const started = await startHandshake(
      drawing(vector.init_ephemeral),
      { own, theirKey: vector.init_remote_static, prologue: vector.init_prologue },
      first.payload,
    );
    assert.equal(hex(started.first), hex(first.ciphertext));
    const answered = await answerHandshake(
      drawing(vector.resp_ephemeral),
      { own: pairOf(vector.resp_static), prologue: vector.resp_prologue },
      first.ciphertext,
      second.payload,
    );
    assert.equal(hex(answered.theirKey), hex(own.publicKey));
    assert.equal(hex(answered.second), hex(second.ciphertext));
    const finished = await started.finish(second.ciphertext);
    assert.equal(hex(finished.payload), hex(second.payload));

    let from: Session = finished.session;
    let to: Session = answered.session;
    for (const { payload, ciphertext } of later) {
      assert.equal(hex(await from.sending.seal(NOTHING, payload)), hex(ciphertext));
      assert.equal(hex(await to.receiving.open(NOTHING, ciphertext)), hex(payload));
      [from, to] = [to, from];
    }
  });
}

void test("a key that makes every shared secret zero gives no secret, and a cut key is a fault", () => {
  // The points of small order in https://cr.yp.to/ecdh.html#validate that X25519 can meet.
  const points = [
    "0000000000000000000000000000000000000000000000000000000000000000",
    "0100000000000000000000000000000000000000000000000000000000000000",
    "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
    "edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
    "eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
    "e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800",
    "5f9c95bca3508c24b1d0b1559c83ef5b04445cc4581c8e86d8224eddd09f1157",
  ];
  const { privateKey } = testCrypto.newKeyPair();
  for (const point of points) {
    const theirKey = Uint8Array.from(Buffer.from(point, "hex"));
    assert.equal(testCrypto.sharedSecret(privateKey, theirKey), undefined);
  }
  assert.throws(() => testCrypto.sharedSecret(privateKey, new Uint8Array(31)));
});

void test("each new key pair is another one, and its private half does not print", () => {
  const [one, two] = [testCrypto.newKeyPair(), testCrypto.newKeyPair()];
  assert.equal(one.publicKey.length, 32);
  assert.notEqual(hex(one.publicKey), hex(two.publicKey));
  assert.equal(inspect(one.privateKey, { showHidden: true }), "<redacted>");
});

// The Noise handshake checked against vectors two other implementations published, on Electron's
// Node, whose crypto the desktop uses. Every key here is one of theirs or made for the test.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { Redacted, Schema } from "effect";
import type { LinkCrypto } from "../../src/phone-link/crypto.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";
import {
  answerHandshake,
  CipherState,
  MAX_MESSAGES,
  type Session,
  startHandshake,
} from "../../src/phone-link/noise.ts";
import { LinkRefused } from "../../src/phone-link/refused.ts";

const Bytes = Schema.Uint8ArrayFromHex;
const Vectors = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({
      source: Schema.String,
      protocol_name: Schema.Literal("Noise_IK_25519_AESGCM_SHA256"),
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
const vectors = Schema.decodeUnknownSync(Vectors)(
  readFileSync(fileURLToPath(new URL("noise-ik-vectors.json", import.meta.url)), "utf8"),
);

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const pairOf = (privateKey: Uint8Array) => nodeCrypto.keyPairOf(Redacted.make(privateKey));
/** A vector fixes the key each side draws for one connection, so this side draws that one. */
const drawing = (ephemeral: Uint8Array): LinkCrypto => ({
  ...nodeCrypto,
  newKeyPair: () => pairOf(ephemeral),
});
const utf8 = (text: string) => new TextEncoder().encode(text);
const NOTHING = new Uint8Array();
const refusedAs = (why: string) => (error: unknown) =>
  error instanceof LinkRefused && error.why === why;

for (const vector of vectors) {
  const [first, second, ...later] = vector.messages;
  void test(`both sides write and read each message of ${new URL(vector.source).pathname.split("/")[2]}'s vector`, async () => {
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
    assert.equal(hex(answered.payload), hex(first.payload));
    assert.equal(hex(answered.theirKey), hex(own.publicKey));
    assert.equal(hex(answered.second), hex(second.ciphertext));
    const finished = await started.finish(second.ciphertext);
    assert.equal(hex(finished.payload), hex(second.payload));

    // The later messages take turns, the side that started first.
    let from: Session = finished.session;
    let to: Session = answered.session;
    for (const { payload, ciphertext } of later) {
      assert.equal(hex(await from.sending.seal(NOTHING, payload)), hex(ciphertext));
      assert.equal(hex(await to.receiving.open(NOTHING, ciphertext)), hex(payload));
      [from, to] = [to, from];
    }
  });
}

const PROLOGUE = utf8("a test");
const phone = nodeCrypto.newKeyPair();
const computer = nodeCrypto.newKeyPair();
const calling = (theirKey = computer.publicKey, prologue = PROLOGUE) =>
  startHandshake(nodeCrypto, { own: phone, theirKey, prologue }, NOTHING);
const answering = (first: Uint8Array, own = computer) =>
  answerHandshake(nodeCrypto, { own, prologue: PROLOGUE }, first, NOTHING);

void test("a computer without the key the phone was given cannot read or answer it", async () => {
  const other = nodeCrypto.newKeyPair();
  const started = await calling();
  await assert.rejects(answering(started.first, other), refusedAs("handshake"));
  // An answer made for another phone's call fits this one no better.
  const { second } = await answering((await calling()).first);
  await assert.rejects(started.finish(second), refusedAs("handshake"));
});

void test("a handshake for another purpose is refused", async () => {
  const { first } = await calling(computer.publicKey, utf8("another purpose"));
  await assert.rejects(answering(first), refusedAs("handshake"));
});

/** `message` with each byte changed in turn, then cut, emptied and with a byte more. */
const spoilt = (message: Uint8Array) => [
  ...Array.from(message, (byte, at) => message.with(at, byte ^ 1)),
  message.subarray(0, -1),
  message.subarray(0, 20),
  NOTHING,
  Uint8Array.of(...message, 0),
];

void test("a handshake with any byte changed, cut or added is refused", async () => {
  const { first } = await calling();
  for (const changed of spoilt(first))
    await assert.rejects(answering(changed), refusedAs("handshake"));
  // A phone hears one answer for each call, so each changed answer gets a call of its own.
  const { length } = spoilt((await answering(first)).second);
  for (let at = 0; at < length; at += 1) {
    const started = await calling();
    const { second } = await answering(started.first);
    const changed = spoilt(second)[at];
    assert(changed !== undefined);
    await assert.rejects(started.finish(changed), refusedAs("handshake"));
  }
});

void test("a key that makes every shared secret zero is refused", async () => {
  // The points of small order in https://cr.yp.to/ecdh.html#validate that X25519 can meet.
  const points = [
    "0000000000000000000000000000000000000000000000000000000000000000",
    "0100000000000000000000000000000000000000000000000000000000000000",
    "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
    "edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
    "eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
    "e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800",
    "5f9c95bca3508c24b1d0b1559c83ef5b04445cc4581c8e86d8224eddd09f1157",
  ].map((point) => Uint8Array.from(Buffer.from(point, "hex")));
  const { first } = await calling();
  for (const point of points) {
    assert.equal(nodeCrypto.sharedSecret(phone.privateKey, point), undefined);
    await assert.rejects(calling(point), refusedAs("handshake"));
    const swapped = Uint8Array.of(...point, ...first.subarray(point.length));
    await assert.rejects(answering(swapped), refusedAs("handshake"));
  }
});

void test("a key stops before AES-GCM has sealed too much with it, and never uses a counter twice", async () => {
  const key = new Uint8Array(32).fill(7);
  const last = new CipherState(nodeCrypto, key, MAX_MESSAGES - 1);
  const [sealed, refused] = await Promise.allSettled([
    last.seal(NOTHING, utf8("one")),
    last.seal(NOTHING, utf8("two")),
  ]);
  assert.equal(sealed.status, "fulfilled");
  assert(refused.status === "rejected" && refusedAs("usedUp")(refused.reason));
  const reader = new CipherState(nodeCrypto, key, MAX_MESSAGES);
  await assert.rejects(reader.open(NOTHING, new Uint8Array(16)), refusedAs("usedUp"));

  const both = new CipherState(nodeCrypto, key);
  const [one, two] = await Promise.all([
    both.seal(NOTHING, utf8("same")),
    both.seal(NOTHING, utf8("same")),
  ]);
  assert.notEqual(hex(one), hex(two));
});

void test("no key shows in a printed key pair or connection, or in the error for a broken key", async () => {
  assert.equal(inspect(computer.privateKey, { showHidden: true }), "<redacted>");
  assert.equal(JSON.stringify(computer.privateKey), '"<redacted>"');
  const { session } = await answering((await calling()).first);
  assert.equal(
    inspect(session, { depth: 9, showHidden: true }),
    "{ sending: CipherState {}, receiving: CipherState {} }",
  );
  const cut = new Uint8Array(31).fill(171);
  assert.throws(
    () => pairOf(cut),
    (error: unknown) => !/171|ab ?ab|q6ur/.test(inspect(error, { depth: 9, showHidden: true })),
  );
});

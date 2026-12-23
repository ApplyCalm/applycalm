// The one-time codes and the words of the QR code, against a clock the test moves.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect, Redacted } from "effect";
import { TestClock } from "effect/testing";
import { CODE_LASTS_MS, PairingCodes, sixDigits } from "../../src/phone-link/codes.ts";
import { readInvite, writeInvite } from "../../src/phone-link/invite.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";

const atClock = <A>(effect: Effect.Effect<A>) =>
  Effect.runPromise(effect.pipe(Effect.provide(TestClock.layer())));

void test("a code works once, also for two phones that send it together", () =>
  atClock(
    Effect.gen(function* () {
      const codes = new PairingCodes();
      const code = yield* codes.issue;
      const both = yield* Effect.all([codes.spend(code), codes.spend(code)], {
        concurrency: "unbounded",
      });
      assert.deepEqual(
        both.toSorted((a, b) => Number(a) - Number(b)),
        [false, true],
      );
      assert.equal(yield* codes.spend(code), false);
    }),
  ));

void test("a code ends after five minutes", () =>
  atClock(
    Effect.gen(function* () {
      const codes = new PairingCodes();
      const old = yield* codes.issue;
      yield* TestClock.adjust(CODE_LASTS_MS);
      assert.equal(yield* codes.spend(old), false);
      const code = yield* codes.issue;
      yield* TestClock.adjust(CODE_LASTS_MS - 1);
      assert.equal(yield* codes.spend(code), true);
      assert.equal(CODE_LASTS_MS, 300_000);
    }),
  ));

void test("a new code ends the one before it, and a wrong one leaves the live one working", () =>
  atClock(
    Effect.gen(function* () {
      const codes = new PairingCodes();
      assert.equal(yield* codes.spend(Redacted.make("A".repeat(22))), false);
      const before = yield* codes.issue;
      const code = yield* codes.issue;
      assert.notEqual(Redacted.value(code), Redacted.value(before));
      assert.equal(yield* codes.spend(before), false);
      assert.equal(yield* codes.spend(Redacted.make("")), false);
      assert(
        !inspect([code, codes], { depth: 9, showHidden: true }).includes(Redacted.value(code)),
      );
      assert.equal(yield* codes.spend(code), true);
    }),
  ));

void test("the digits are always six", () => {
  for (let at = 0; at < 1000; at += 1) assert.match(sixDigits(), /^\d{6}$/);
});

void test("the QR code's words read back, and other words are no invite", () =>
  atClock(
    Effect.gen(function* () {
      const code = yield* new PairingCodes().issue;
      const { publicKey } = nodeCrypto.newKeyPair();
      const invite = { hosts: ["192.168.1.20"], port: 47_321, key: publicKey, code };
      const text = writeInvite(invite);
      const read = readInvite(` ${text}\n`);
      assert(read !== undefined);
      assert.deepEqual([read.hosts, read.port], [invite.hosts, invite.port]);
      assert.deepEqual(Buffer.from(read.key), publicKey);
      assert.equal(Redacted.value(read.code), Redacted.value(code));
      for (const other of [
        "",
        "https://applycalm.example/pair",
        "{}",
        text.replace("192.168.1.20", "evil.example/"),
        text.replace("47321", "0"),
        text.replace('"phone"', '"other"'),
        text.replace(/"key":"[^"]{4}/, '"key":"'),
      ])
        assert.equal(readInvite(other), undefined);
      assert.throws(
        () => writeInvite({ ...invite, port: 0 }),
        (error: unknown) => !inspect(error, { depth: 9 }).includes(Redacted.value(code)),
      );
    }),
  ));

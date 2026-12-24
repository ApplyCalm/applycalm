// A phone and the computer from the first message to the end, with the desktop's real crypto on
// both sides. Every refusal must end the connection. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect, Redacted } from "effect";
import { TestClock } from "effect/testing";
import { Channel, partsOf } from "../../src/phone-link/channel.ts";
import { PairingCodes, sixDigits } from "../../src/phone-link/codes.ts";
import type { LinkCrypto, Sealing } from "../../src/phone-link/crypto.ts";
import { ComputerEnd, PhoneEnd } from "../../src/phone-link/link.ts";
import { type FromComputer, type FromPhone, PROTOCOL } from "../../src/phone-link/messages.ts";
import { nodeCrypto } from "../../src/phone-link/node-crypto.ts";
import { answerHandshake, NOTHING, startHandshake } from "../../src/phone-link/noise.ts";
import { join, opened, PLACE, side } from "./joined.ts";
import { utf8 } from "./two-sides.ts";

const SHOWN = { width: 390, height: 700, tab: 3, document: 1 };
const TAP: FromPhone = { type: "tap", id: 1, tab: 3, picture: 1, x: 10, y: 20 };
const typed = (text: string): FromPhone => ({ type: "text", id: 1, tab: 3, picture: 1, text });
const CODE = Redacted.make("AbCdEfGhIjKlMnOpQr_-12");
const taken = (frames: Uint8Array[]): Uint8Array => {
  const frame = frames.shift();
  assert(frame !== undefined, "Nothing was sent.");
  return frame;
};

void test("a phone meets the computer, sends its code, waits for Allow and then hears what waits", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const codes = new PairingCodes();
      const code = yield* codes.issue;
      const { phone, computer, atPhone, atComputer, phoneKeys, own, settle } =
        yield* Effect.promise(() => opened(false));
      assert.deepEqual(Buffer.from(atPhone.opened[0] ?? NOTHING), own.publicKey);
      assert.deepEqual(Buffer.from(atComputer.opened[0] ?? NOTHING), phoneKeys.publicKey);

      yield* Effect.promise(() => phone.send({ type: "pair", code, name: "Rana's phone" }));
      yield* Effect.promise(settle);
      const [ask] = atComputer.heard;
      assert(ask?.type === "pair");
      assert.equal(ask.name, "Rana's phone");
      assert.equal(yield* codes.spend(ask.code), true);
      const digits = sixDigits();
      yield* Effect.promise(() =>
        computer.answerPairing({ type: "pair", state: "waiting", digits }),
      );
      yield* Effect.promise(settle);
      assert.deepEqual(atPhone.heard, [{ type: "pair", state: "waiting", digits }]);

      yield* Effect.promise(() => computer.allow(PLACE));
      const picture: FromComputer = {
        type: "picture",
        number: 1,
        ...SHOWN,
        jpeg: Uint8Array.from({ length: 200_000 }, (_, at) => at % 256),
      };
      yield* Effect.promise(() => computer.send({ type: "needsYou", waiting: [] }));
      yield* Effect.promise(() => computer.send(picture));
      yield* Effect.promise(() => phone.send(TAP));
      yield* Effect.promise(settle);
      assert.deepEqual(atPhone.heard.slice(1), [
        { type: "pair", state: "allowed", ...PLACE },
        { type: "needsYou", waiting: [] },
        picture,
      ]);
      assert.deepEqual(atComputer.heard.slice(1), [TAP]);
      assert.deepEqual([atPhone.closed, atComputer.closed], [0, 0]);
    }).pipe(Effect.provide(TestClock.layer())),
  ));

void test("a second phone with a code already used is refused", () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const codes = new PairingCodes();
      const code = yield* codes.issue;
      const answers: boolean[] = [];
      for (const name of ["Rana's phone", "Another phone"]) {
        const { phone, computer, atPhone, atComputer, settle } = yield* Effect.promise(() =>
          opened(false),
        );
        yield* Effect.promise(() => phone.send({ type: "pair", code, name }));
        yield* Effect.promise(settle);
        const [ask] = atComputer.heard;
        assert(ask?.type === "pair");
        const right = yield* codes.spend(ask.code);
        answers.push(right);
        if (right) continue;
        yield* Effect.promise(() => computer.answerPairing({ type: "pair", state: "refused" }));
        computer.end();
        yield* Effect.promise(settle);
        assert.deepEqual(atPhone.heard, [{ type: "pair", state: "refused" }]);
        assert.equal(atComputer.closed, 1);
      }
      assert.deepEqual(answers, [true, false]);
    }).pipe(Effect.provide(TestClock.layer())),
  ));

void test("a phone the person has not allowed does nothing and hears nothing", async () => {
  const { computer, phone, atComputer, settle } = await opened(false);
  assert.throws(() => computer.send({ type: "needsYou", waiting: [] }), /not allowed/);
  assert.equal(atComputer.sent.length, 0);
  await phone.send(TAP);
  await settle();
  assert.deepEqual([atComputer.heard, atComputer.ended], [[], ["notUnderstood"]]);

  const long = await opened(false);
  await long.phone.send(typed("a".repeat(2000)));
  await long.settle();
  assert.deepEqual([long.atComputer.heard, long.atComputer.ended], [[], ["tooLarge"]]);
});

void test("nobody can be allowed before their first message opened", async () => {
  const { phone, computer, atPhone, atComputer } = join();
  assert.throws(() => computer.allow(PLACE), /not open/);
  await phone.start();
  await computer.receive(taken(atPhone.sent));
  assert.throws(() => computer.allow(PLACE), /not open/);
  assert.throws(() => computer.send({ type: "needsYou", waiting: [] }), /not allowed/);
  assert.throws(() => phone.send({ type: "pair", code: CODE, name: "Rana" }), /not open/);
  assert.deepEqual(atComputer.opened, []);
});

void test("a phone with another computer's key gets no answer", async () => {
  const { phone, atPhone, atComputer, settle } = join({
    scanned: nodeCrypto.newKeyPair().publicKey,
  });
  await phone.start();
  await settle();
  assert.deepEqual([atComputer.ended, atComputer.closed], [["handshake"], 1]);
  assert.deepEqual([atComputer.opened, atPhone.opened], [[], []]);
});

void test("a computer without the key in the QR code never gets the phone's code", async () => {
  const { phone, atPhone } = join();
  await phone.start();
  taken(atPhone.sent);
  // It answers with keys of its own, as it cannot read what the phone sent.
  const impostor = nodeCrypto.newKeyPair();
  const prologue = utf8("ApplyCalm phone link");
  const lure = { own: nodeCrypto.newKeyPair(), theirKey: impostor.publicKey, prologue };
  const started = await startHandshake(nodeCrypto, lure, NOTHING);
  const own = { own: impostor, prologue };
  const { second } = await answerHandshake(nodeCrypto, own, started.first, NOTHING);
  await phone.receive(second);
  assert.deepEqual([atPhone.ended, atPhone.closed], [["handshake"], 1]);
  assert.deepEqual([atPhone.opened, atPhone.sent], [[], []]);
  assert.throws(() => phone.send({ type: "pair", code: CODE, name: "Rana" }), /not open/);
});

void test("a handshake that carries anything more is refused by both sides", async () => {
  const prologue = utf8("ApplyCalm phone link");
  const { computer, atComputer, own } = join();
  const calling = { own: nodeCrypto.newKeyPair(), theirKey: own.publicKey, prologue };
  await computer.receive((await startHandshake(nodeCrypto, calling, utf8("more"))).first);
  assert.deepEqual([atComputer.ended, atComputer.sent], [["handshake"], []]);

  const { phone, atPhone, own: answering } = join();
  await phone.start();
  const answerer = { own: answering, prologue };
  const { second } = await answerHandshake(nodeCrypto, answerer, taken(atPhone.sent), utf8("more"));
  await phone.receive(second);
  assert.deepEqual([atPhone.ended, atPhone.opened, atPhone.sent], [["handshake"], [], []]);
});

void test("a recorded connection played again reaches nobody", async () => {
  const { phone, computer, atPhone, atComputer, own, settle } = join();
  const recorded: Uint8Array[] = [];
  await phone.start();
  while (atPhone.sent.length > 0) {
    const frame = taken(atPhone.sent);
    recorded.push(frame);
    await computer.receive(frame);
    for (const answer of atComputer.sent.splice(0)) await phone.receive(answer);
  }
  await computer.allow(PLACE);
  await settle();
  await phone.send(TAP);
  recorded.push(...atPhone.sent.splice(0));
  assert.equal(recorded.length, 3);

  const again = side<FromPhone>();
  const replayed = new ComputerEnd(nodeCrypto, own, again.wire, again.events);
  for (const frame of recorded) await replayed.receive(frame);
  assert.deepEqual([again.opened, again.heard, again.ended], [[], [], ["damaged"]]);
  assert.equal(again.closed, 1);
});

void test("each spoilt message ends the connection, and nothing after it is heard or sent", async () => {
  const spoilt: Record<string, (sent: readonly Uint8Array[]) => readonly Uint8Array[]> = {
    changed: ([one = NOTHING]) => [one.with(5, (one[5] ?? 0) ^ 1)],
    cut: ([one = NOTHING]) => [one.subarray(0, -3)],
    repeated: ([one = NOTHING]) => [one, one],
    reordered: ([one = NOTHING, two = NOTHING]) => [two, one],
    late: ([one = NOTHING, two = NOTHING, three = NOTHING]) => [one, three, two],
    oversized: () => [new Uint8Array(65_536)],
    empty: () => [NOTHING],
  };
  for (const [name, spoil] of Object.entries(spoilt)) {
    const { phone, computer, atPhone, atComputer } = await opened();
    for (const text of ["one", "two", "three", "four"]) await phone.send(typed(text));
    const sent = atPhone.sent.splice(0);
    const heard = name === "repeated" || name === "late" ? [typed("one")] : [];
    for (const frame of spoil(sent)) await computer.receive(frame);
    for (const frame of sent) await computer.receive(frame);
    assert.deepEqual(atComputer.heard, heard, name);
    assert.deepEqual(atComputer.ended, [name === "oversized" ? "tooLarge" : "damaged"], name);
    assert.equal(atComputer.closed, 1, name);
    assert.throws(() => computer.send({ type: "needsYou", waiting: [] }), /not open/);
    assert.deepEqual(atComputer.sent, [], name);
  }
});

void test("the phone too ends the connection on a spoilt message", async () => {
  const { phone, computer, atPhone, atComputer } = await opened();
  await computer.send({ type: "jobChanged", application: "42" });
  const frame = taken(atComputer.sent);
  await phone.receive(frame.with(0, (frame[0] ?? 0) ^ 1));
  await phone.receive(frame);
  assert.deepEqual([atPhone.ended, atPhone.closed], [["damaged"], 1]);
  assert.deepEqual(atPhone.heard, [{ type: "pair", state: "allowed", ...PLACE }]);
});

void test("what arrives after this side ended the connection is dropped, with no word of an end", async () => {
  const { phone, computer, atPhone, atComputer } = await opened();
  await phone.send(TAP);
  const arriving = computer.receive(taken(atPhone.sent));
  computer.end();
  computer.end();
  await arriving;
  assert.deepEqual([atComputer.heard, atComputer.ended, atComputer.closed], [[], [], 1]);
});

void test("a connection ended while a message opens says nothing of that message", async () => {
  for (const at of ["hello", "message"]) {
    const ending = { now: false };
    const phoneCrypto: LinkCrypto = {
      ...nodeCrypto,
      open: async (key, sealing) => {
        const plain = await nodeCrypto.open(key, sealing);
        if (ending.now) phone.end();
        return plain;
      },
    };
    const { phone, computer, atPhone, atComputer, settle } = join({ phoneCrypto });
    await phone.start();
    await computer.receive(taken(atPhone.sent));
    await phone.receive(taken(atComputer.sent));
    if (at === "message") {
      await settle();
      await computer.allow(PLACE);
    } else await computer.receive(taken(atPhone.sent));
    ending.now = true;
    await phone.receive(taken(atComputer.sent));
    assert.deepEqual([atPhone.heard, atPhone.ended, atPhone.closed], [[], [], 1], at);
    assert.equal(atPhone.opened.length, at === "message" ? 1 : 0);
  }
});

/** The phone's crypto. Of the calls that wait together, the first is answered last. */
function answersOutOfOrder(): LinkCrypto {
  let waiting = 0;
  const later = async <A>(answer: Promise<A>): Promise<A> => {
    waiting += 1;
    for (let turn = 200 - 10 * waiting; turn > 0; turn -= 1) await Promise.resolve();
    waiting -= 1;
    return answer;
  };
  return {
    ...nodeCrypto,
    seal: (key: Uint8Array, sealing: Sealing) => later(nodeCrypto.seal(key, sealing)),
    open: (key: Uint8Array, sealing: Sealing) => later(nodeCrypto.open(key, sealing)),
  };
}

void test("messages sent at once arrive in the order they were sent", async () => {
  const { phone, computer, atPhone, atComputer } = await opened(true, {
    phoneCrypto: answersOutOfOrder(),
  });
  const words = Array.from({ length: 12 }, (_, at) => `word ${at}`);
  await Promise.all(words.map((word) => phone.send(typed(word))));
  await Promise.all(atPhone.sent.splice(0).map((frame) => computer.receive(frame)));
  assert.deepEqual(atComputer.heard, words.map(typed));
  const boxes = words.map((message) => {
    return { type: "box", tab: 1, box: { id: 1, kind: "alert", message } } as const;
  });
  for (const box of boxes) await computer.send(box);
  await Promise.all(atComputer.sent.splice(0).map((frame) => phone.receive(frame)));
  assert.deepEqual(atPhone.heard.slice(1), boxes);
  assert.deepEqual(atPhone.ended, []);
});

/** A phone of another version, which speaks the same handshake. */
async function phoneOfVersion(protocol: number, oldest: number) {
  const { computer, atComputer, own } = join();
  const itself = { own: nodeCrypto.newKeyPair(), prologue: utf8("ApplyCalm phone link") };
  const calling = { ...itself, theirKey: own.publicKey };
  const { first, finish } = await startHandshake(nodeCrypto, calling, NOTHING);
  await computer.receive(first);
  const channel = new Channel((await finish(taken(atComputer.sent))).session);
  const hello = utf8(JSON.stringify({ type: "hello", protocol, oldest }));
  for (const part of partsOf({ kind: "json", bytes: hello }))
    await computer.receive(await channel.seal(part));
  const answer = await channel.open(taken(atComputer.sent), 1024);
  return { atComputer, answer: new TextDecoder().decode(answer?.bytes) };
}

void test("a phone too old or too new still hears the computer's version before the end", async () => {
  for (const [protocol, oldest, why] of [
    [PROTOCOL + 2, PROTOCOL + 1, "updateComputer"],
    [PROTOCOL + 2, PROTOCOL, undefined],
  ] as const) {
    const { atComputer, answer } = await phoneOfVersion(protocol, oldest);
    assert.match(answer, new RegExp(`"protocol":${PROTOCOL}\\b`));
    assert.deepEqual(atComputer.ended, why === undefined ? [] : [why]);
    assert.equal(atComputer.opened.length, why === undefined ? 1 : 0);
  }
});

void test("a fault of the app's own ends the connection and reaches the caller", async () => {
  const { phone, own } = join();
  const mine = side<FromComputer>();
  const broken: LinkCrypto = {
    ...nodeCrypto,
    seal: () => Promise.reject(new Error("The phone's crypto is gone.")),
  };
  const keys = { own: nodeCrypto.newKeyPair(), theirKey: own.publicKey };
  const failing = new PhoneEnd(broken, keys, mine.wire, mine.events);
  await assert.rejects(failing.start(), /crypto is gone/);
  assert.deepEqual([mine.ended, mine.closed], [[], 1]);
  assert.throws(() => phone.send(TAP), /not open/);
});

void test("a message longer than the other side takes is never sent", async () => {
  const { computer, atComputer } = await opened();
  const jpeg = new Uint8Array(4 * 1024 * 1024);
  const picture: FromComputer = { type: "picture", number: 1, ...SHOWN, jpeg };
  assert.throws(() => computer.send(picture), /longer than/);
  assert.deepEqual([atComputer.sent, atComputer.closed], [[], 0]);
});

void test("neither end shows a key or a message when it is printed", async () => {
  const { phone, computer } = await opened();
  assert.deepEqual(
    [phone, computer].map((end) => inspect(end, { depth: 9, showHidden: true })),
    [
      "PhoneEnd { them: 'computer', theirLimit: 1048576 }",
      "ComputerEnd { them: 'phone', theirLimit: 4194304 }",
    ],
  );
});

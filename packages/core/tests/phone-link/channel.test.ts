// Whole messages over one connection: what arrives is what was sent, once and in order, and
// anything else is refused. The desktop's own crypto seals and opens them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Channel, type Packed, PART_BYTES, partsOf } from "../../src/phone-link/channel.ts";
import { NOISE_MESSAGE_MAX } from "../../src/phone-link/noise.ts";
import { connected, refusedAs, utf8 } from "./two-sides.ts";

const LIMIT = 200_000;
const json = (text: string): Packed => ({ kind: "json", bytes: utf8(text) });
const picture = (length: number): Packed => ({
  kind: "picture",
  bytes: Uint8Array.from({ length }, (_, at) => at % 251),
});

/** Each part of `packed` sealed by `from`, in order. */
async function sealed(from: Channel, packed: Packed): Promise<Uint8Array[]> {
  const frames: Uint8Array[] = [];
  for (const part of partsOf(packed)) frames.push(await from.seal(part));
  return frames;
}

const sides = async () => {
  const { phone, computer } = await connected();
  return { phone: new Channel(phone), computer: new Channel(computer) };
};

void test("messages of each kind and length arrive whole, in both directions", async () => {
  const { phone, computer } = await sides();
  for (const packed of [
    json("{}"),
    json(""),
    picture(PART_BYTES - 1),
    picture(PART_BYTES),
    picture(PART_BYTES + 1),
    picture(3 * PART_BYTES),
  ]) {
    for (const [from, to] of [
      [phone, computer],
      [computer, phone],
    ] as const) {
      const frames = await sealed(from, packed);
      assert.equal(frames.length, Math.max(1, Math.ceil(packed.bytes.length / PART_BYTES)));
      assert(frames.every((frame) => frame.length <= NOISE_MESSAGE_MAX));
      const last = frames.pop();
      assert(last !== undefined);
      for (const frame of frames) assert.equal(await to.open(frame, LIMIT), undefined);
      const whole = await to.open(last, LIMIT);
      assert.equal(whole?.kind, packed.kind);
      assert.deepEqual(Buffer.from(whole.bytes), Buffer.from(packed.bytes));
    }
  }
});

void test("a message changed on its way is refused, whichever byte it is", async () => {
  const [frame] = await sealed((await sides()).phone, json("[1]"));
  assert(frame !== undefined);
  for (let at = 0; at < frame.length; at += 1) {
    const { phone, computer } = await sides();
    const [sent] = await sealed(phone, json("[1]"));
    const changed = sent?.with(at, (sent[at] ?? 0) ^ 128);
    assert(changed !== undefined);
    await assert.rejects(computer.open(changed, LIMIT), refusedAs("damaged"));
  }
});

void test("a message cut short or made longer is refused", async () => {
  for (const spoil of [
    (sent: Uint8Array) => sent.subarray(0, -1),
    (sent: Uint8Array) => sent.subarray(0, 15),
    (sent: Uint8Array) => sent.subarray(0, 0),
    (sent: Uint8Array) => Uint8Array.of(...sent, 0),
  ]) {
    const { phone, computer } = await sides();
    const [sent] = await sealed(phone, json("[1]"));
    assert(sent !== undefined);
    await assert.rejects(computer.open(spoil(sent), LIMIT), refusedAs("damaged"));
  }
});

void test("a message sent again, out of its turn or after one that was held back is refused", async () => {
  for (const order of [[0, 0], [1], [0, 2]]) {
    const { phone, computer } = await sides();
    const frames = [
      await phone.seal(utf8("\u0000one")),
      await phone.seal(utf8("\u0000two")),
      await phone.seal(utf8("\u0000three")),
    ];
    const arriving = order.map((at) => frames[at] ?? new Uint8Array());
    const last = arriving.pop();
    assert(last !== undefined);
    for (const frame of arriving) assert.equal((await computer.open(frame, LIMIT))?.kind, "json");
    await assert.rejects(computer.open(last, LIMIT), refusedAs("damaged"));
  }
});

void test("a message recorded on an earlier connection, or sent back to its sender, is refused", async () => {
  const earlier = await sides();
  const [recorded] = await sealed(earlier.phone, json("[1]"));
  assert(recorded !== undefined);
  assert.equal((await earlier.computer.open(recorded, LIMIT))?.kind, "json");
  const { phone, computer } = await sides();
  await assert.rejects(computer.open(recorded, LIMIT), refusedAs("damaged"));
  const [own] = await sealed(phone, json("[1]"));
  assert(own !== undefined);
  await assert.rejects(phone.open(own, LIMIT), refusedAs("damaged"));
});

void test("a message over the limit is refused at the part that passes it, before the rest arrives", async () => {
  const { phone, computer } = await sides();
  const [first, second, third] = await sealed(phone, picture(3 * PART_BYTES));
  assert(first !== undefined && second !== undefined && third !== undefined);
  assert.equal(await computer.open(first, 2 * PART_BYTES - 1), undefined);
  await assert.rejects(computer.open(second, 2 * PART_BYTES - 1), refusedAs("tooLarge"));

  const other = await sides();
  const [small] = await sealed(other.phone, json("12345"));
  assert(small !== undefined);
  await assert.rejects(other.computer.open(small, 4), refusedAs("tooLarge"));
  const huge = new Uint8Array(NOISE_MESSAGE_MAX + 1);
  await assert.rejects(other.computer.open(huge, LIMIT), refusedAs("tooLarge"));
});

void test("a part this app never writes is refused, though the other side sealed it", async () => {
  const full = new Uint8Array(PART_BYTES);
  for (const parts of [
    [new Uint8Array()],
    [Uint8Array.of(4)],
    [Uint8Array.of(255, 1)],
    // Another part follows, yet this one has room left.
    [Uint8Array.of(2)],
    [Uint8Array.of(2, 1, 1)],
    // A picture begins inside a message of words.
    [Uint8Array.of(2, ...full), Uint8Array.of(1, 1)],
  ]) {
    const { phone, computer } = await sides();
    const last = parts.pop();
    assert(last !== undefined);
    for (const part of parts)
      assert.equal(await computer.open(await phone.seal(part), LIMIT), undefined);
    const frame = await phone.seal(last);
    await assert.rejects(computer.open(frame, LIMIT), refusedAs("notUnderstood"));
  }
});

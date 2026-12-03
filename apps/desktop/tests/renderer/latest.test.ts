// A page keeps only its latest read, so an older read that ends later never shows stale rows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { latestReads } from "../../src/renderer/latest.ts";

/** A read the test ends when it chooses, with `value`. */
function held(value: string) {
  const { promise, resolve } = Promise.withResolvers<string>();
  return { read: () => promise, end: () => resolve(value) };
}

void test("an older read that ends after a newer one is dropped", async () => {
  const kept: string[] = [];
  const reads = latestReads<string>((value) => kept.push(value));
  const [older, newer] = [held("open"), held("closed")];
  const first = reads.read(older.read);
  const second = reads.read(newer.read);
  newer.end();
  await second;
  older.end();
  await first;
  assert.deepEqual(kept, ["closed"]);
});

void test("reads one after another are each kept", async () => {
  const kept: string[] = [];
  const reads = latestReads<string>((value) => kept.push(value));
  await reads.read(async () => "first");
  await reads.read(async () => "second");
  assert.deepEqual(kept, ["first", "second"]);
});

void test("nothing is kept once the page stops reading", async () => {
  const kept: string[] = [];
  const reads = latestReads<string>((value) => kept.push(value));
  const late = held("late");
  const reading = reads.read(late.read);
  reads.stop();
  late.end();
  await reading;
  assert.deepEqual(kept, []);
});

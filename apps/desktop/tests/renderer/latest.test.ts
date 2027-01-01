// A page keeps only its latest read, so an older read that ends later never shows stale rows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { latestMoves, latestReads, readsByKey } from "../../src/renderer/latest.ts";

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

void test("a move leads until a newer move begins", () => {
  const moves = latestMoves();
  const older = moves.begin();
  assert.equal(older(), true);
  const newer = moves.begin();
  assert.deepEqual([older(), newer()], [false, true]);
});

// Found by the council on #112: a move that ends after the person chose another row, even one
// they then chose again, leads nowhere.
void test("a move begun before the page shows another row leads no more, even back on its row", () => {
  const moves = latestMoves();
  const moving = moves.begin();
  moves.shown();
  moves.shown();
  assert.equal(moving(), false);
});

void test("a late answer of one key is dropped for its newer one, and never for another key's", async () => {
  const kept: string[] = [];
  const readerOf = readsByKey<string>((key, value) => kept.push(`${key}: ${value}`));
  const [old, work] = [held("old"), held("work")];
  const reading = readerOf("claude").read(old.read);
  const working = readerOf("claude-work").read(work.read);
  await readerOf("claude").read(async () => "new");
  old.end();
  await reading;
  work.end();
  await working;
  assert.deepEqual(kept, ["claude: new", "claude-work: work"]);
});

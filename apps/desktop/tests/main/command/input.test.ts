// What the command line tool reads from standard input. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { INPUT_BYTES, readInput } from "../../../src/main/command/input.ts";

/** Gives `given` in parts of `most` bytes, as a pipe can. */
const inParts = (given: Buffer, most: number) => {
  let from = 0;
  return (into: Buffer, at: number) => {
    const read = given.copy(into, at, from, Math.min(from + most, given.length));
    from += read;
    return read;
  };
};

void test("a text comes whole, however few bytes each read gives", () => {
  const text = `ركز على الخرائط${"\n".repeat(60_000)}`;
  for (const most of [1, 7, INPUT_BYTES])
    assert.deepEqual(readInput(inParts(Buffer.from(text), most)), { text });
  assert.deepEqual(
    readInput(() => 0),
    { text: "" },
  );
});

void test("one byte too many is told from the most there is room for", () => {
  for (const most of [1, INPUT_BYTES * 2]) {
    const full = Buffer.alloc(INPUT_BYTES, "a");
    assert.deepEqual(readInput(inParts(full, most)), { text: full.toString() });
    const over = Buffer.alloc(INPUT_BYTES + 1, "a");
    assert.deepEqual(readInput(inParts(over, most)), { wrong: "tooLong" });
  }
  assert.deepEqual(readInput(inParts(Buffer.from([0xff, 0xfe]), 1)), { wrong: "notPlain" });
});

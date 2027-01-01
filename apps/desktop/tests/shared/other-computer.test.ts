// What crosses from the main process to the page of the other computer's answers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseComputerAnswer } from "../../src/shared/other-computer.ts";

void test("an answer that says only that it is done is one too", () => {
  // The main process hands on what the connection gave, where the value is there and undefined.
  const plain = { state: "done", value: undefined };
  assert.deepEqual(parseComputerAnswer(plain), plain);
  assert.deepEqual(parseComputerAnswer({ state: "done" }), { state: "done" });
  const kept = { state: "done", value: { kept: true } };
  assert.deepEqual(parseComputerAnswer(kept), kept);
  assert.throws(() => parseComputerAnswer({ state: "done", value: () => true }));
});

// What Your turn knows of the open questions after each read. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { askedAfter } from "../../../src/renderer/turn/use-asked.ts";

const question = { application: "1", number: 1, at: "", question: "Notice period?", draft: "" };
const read = new Set(["1"]);

void test("a read that failed keeps the questions of the last one that did not", () => {
  const first = askedAfter(undefined, { read, questions: [question] });
  assert.deepEqual(first, { read, questions: [question], failed: false });
  const failed = askedAfter(first, { read: new Set(["1", "2"]), questions: undefined });
  assert.deepEqual(failed, { read: new Set(["1", "2"]), questions: [question], failed: true });
  assert.equal(askedAfter(failed, { read, questions: [] }).questions.length, 0);
  assert.deepEqual(askedAfter(undefined, { read, questions: undefined }).questions, []);
});

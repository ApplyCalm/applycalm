import assert from "node:assert/strict";
import { describe, test } from "node:test";

const problem = process.env["SAMPLE_FAILURE"];
if (problem === "load error") throw new Error("sample load failure");

if (problem === "suite instead of test") {
  void describe("passes", () => {
    assert.equal(1, 1);
  });
} else if (problem !== "missing pass") {
  void test(problem === "wrong pass" ? "something else" : "passes", () => {
    assert.equal(1, 1);
  });
}

void test(problem === "wrong failure" ? "something else" : "fails on purpose", () => {
  if (problem === "unrelated error") throw new Error("sample error inside the test");
  if (problem === "other assertion") assert.equal(3, 4);
  if (problem === "quoted assertion") {
    throw new Error(
      'sample\nAssertionError: sample\nactual: 1,\nexpected: 2,\noperator: "strictEqual",\ncode: "ERR_ASSERTION"',
    );
  }
  if (problem === "misleading fields") assert.equal(3, 4, "sample\nactual: 1,\nexpected: 2,");
  if (problem === "misleading message") assert.equal(3, 4, "sample value\n1 !== 2");
  assert.equal(1, 2);
});

if (problem === "duplicate failure") {
  void test("fails on purpose", () => {
    assert.equal(1, 2);
  });
}

if (problem === "extra failure") {
  void test("another failure", () => {
    assert.fail("sample extra failure");
  });
}

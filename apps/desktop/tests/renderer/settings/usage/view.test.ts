// What the Usage page shows on a visit: what the person last looked at, or its first view.
import assert from "node:assert/strict";
import { test } from "node:test";
import { keptView } from "../../../../src/renderer/settings/usage/view.ts";

const FIRST = { measure: "tokens", days: 7, by: "model", without: [] };

void test("a first visit shows the tokens of a week by model, with every provider counted", () => {
  assert.deepEqual(keptView(null), FIRST);
});

void test("the view the person left is the one they come back to", () => {
  const left = { measure: "cost", days: 90, by: "application", without: ["codex"] };
  assert.deepEqual(keptView(JSON.stringify(left)), left);
});

void test("a view this version cannot read gives way to the first one", () => {
  assert.deepEqual(keptView("{"), FIRST);
  assert.deepEqual(keptView(JSON.stringify({ ...FIRST, days: 14 })), FIRST);
  assert.deepEqual(keptView(JSON.stringify({ ...FIRST, without: ["another"] })), FIRST);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { groupOf } from "../../src/screens/group.ts";

void test("Settings closes as the phone gets, loses or cannot read its computer, and only then", () => {
  const alone = groupOf({ state: "alone", removed: false });
  const paired = groupOf({
    state: "paired",
    connection: "open",
    host: "",
    waiting: undefined,
    old: false,
  });
  const unreadable = groupOf({ state: "unreadable" });
  assert.equal(new Set([alone, paired, unreadable]).size, 3);
  assert.equal(groupOf({ state: "pairing", digits: "042917" }), alone);
  assert.equal(groupOf({ state: "pairingFailed", why: "refused" }), alone);
  assert.equal(
    groupOf({ state: "paired", connection: "away", host: "", waiting: [], old: false }),
    paired,
  );
});

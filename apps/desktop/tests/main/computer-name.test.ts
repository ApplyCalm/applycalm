import assert from "node:assert/strict";
import { test } from "node:test";
import { computerName } from "../../src/main/computer-name.ts";

void test("a computer names itself without the end macOS adds, or not at all", () => {
  assert.deepEqual(computerName("Desk-Two.local"), { name: "Desk-Two" });
  assert.deepEqual(computerName("DESKTOP-4F2"), { name: "DESKTOP-4F2" });
  assert.deepEqual([computerName(""), computerName("a".repeat(61))], [{}, {}]);
});

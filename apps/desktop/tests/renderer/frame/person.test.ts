import assert from "node:assert/strict";
import { test } from "node:test";
import { personOf } from "../../../src/renderer/frame/person.ts";

// Made-up names only (AGENTS.md, rule 8).
void test("the frame shows the first word of the person's name and its first letter", () => {
  assert.deepEqual(personOf("Rana Example"), { first: "Rana", initial: "R" });
  assert.deepEqual(personOf("  maya  haddad "), { first: "maya", initial: "M" });
  assert.deepEqual(personOf("رنا مثال"), { first: "رنا", initial: "ر" });
});

void test("a first letter made of several code points stays whole", () => {
  assert.deepEqual(personOf("E\u0301mile Example"), { first: "E\u0301mile", initial: "E\u0301" });
});

void test("with no name the frame has no person to show", () => {
  assert.equal(personOf(undefined), undefined);
  assert.equal(personOf("   "), undefined);
});

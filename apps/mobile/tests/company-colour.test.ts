import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPANY_COLOURS, companyColour, initialOf } from "../src/company-colour.ts";

// The desktop's own test holds this function to the desktop's.
void test("a company keeps one colour, and a list of companies uses every colour", () => {
  assert.equal(companyColour("Harbour Lane Books"), companyColour("  harbour  lane books "));
  const names = Array.from({ length: 80 }, (_, at) => `Company ${String(at)}`);
  const used = new Set(names.map((name) => companyColour(name)));
  assert.deepEqual([...used].toSorted(), [...COMPANY_COLOURS].toSorted());
});

void test("the initial is the first letter, also one that takes two code units", () => {
  assert.equal(initialOf(" harbour"), "H");
  assert.equal(initialOf("مكتبة"), "م");
  assert.equal(initialOf("𝒜cme"), "𝒜");
  assert.equal(initialOf(""), "");
});

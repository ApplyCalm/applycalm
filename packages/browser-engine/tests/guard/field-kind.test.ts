// The attributes by which a form says what a field takes, in any language (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { asksByKind } from "../../src/guard/field-kind.ts";
import { isSensitive } from "../../src/guard/sensitive.ts";

void test("a password, a code, a birthday or a card is the person's by its attributes alone", () => {
  assert.equal(asksByKind({ type: "Password" }), true);
  for (const autocomplete of ["bday", "bday-year", "cc-number", "shipping one-time-code"])
    assert.equal(asksByKind({ autocomplete }), true, autocomplete);
  assert.equal(asksByKind({ type: "text", autocomplete: "given-name" }), false);
  assert.equal(asksByKind({}), false);
});

void test("the words of a field in a language with no table change nothing about that", () => {
  assert.equal(isSensitive({ name: "Nenosiri", role: "textbox", type: "password" }), true);
  assert.equal(
    isSensitive({ name: "Tarehe ya kuzaliwa", role: "textbox", autocomplete: "bday" }),
    true,
  );
});

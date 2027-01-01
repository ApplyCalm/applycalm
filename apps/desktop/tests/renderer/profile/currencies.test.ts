import assert from "node:assert/strict";
import { test } from "node:test";
import NAMES from "../../../../mobile/src/currency-names.json" with { type: "json" };
import { currencyChoices, currencyName } from "../../../src/renderer/profile/currencies.ts";

void test("a currency is found by its name or its code, once each", () => {
  assert.equal(currencyName("EGP", "en"), "Egyptian Pound (EGP)");
  for (const language of ["en", "ar"] as const) {
    const choices = currencyChoices(language);
    assert.equal(new Set(choices.map(({ label }) => label)).size, choices.length);
    for (const { value, label } of choices) assert.ok(label.includes(value));
  }
});

void test("the phone offers every currency the computer does", () => {
  for (const language of ["en", "ar"] as const) {
    const codes = new Set(currencyChoices(language).map(({ value }) => value));
    assert.ok(codes.size > 0);
    assert.deepEqual(new Set(Object.keys(NAMES[language])), codes);
  }
});

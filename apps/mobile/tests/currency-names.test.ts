import assert from "node:assert/strict";
import { test } from "node:test";
import { currenciesWith, currencyName } from "../src/currency-names.ts";

// The codes are held against the desktop's own in desktop/tests/renderer/profile/currencies.test.ts.
void test("a currency is found by its name or its code, in either language", () => {
  assert.equal(currencyName("EGP", "en"), "Egyptian Pound (EGP)");
  assert.equal(currencyName("XXX", "en"), "XXX");
  assert.deepEqual(
    currenciesWith("egypt", "en").map(({ id }) => id),
    ["EGP"],
  );
  assert.ok(currenciesWith("egp", "ar").some(({ id }) => id === "EGP"));
  assert.ok(currenciesWith("جنيه", "ar").length > 1);
  assert.deepEqual(currenciesWith("no such thing", "en"), []);
});

void test("the chosen currency and the one of the phone's region come first, once each", () => {
  const ids = currenciesWith("", "en", ["GBP", "GBP", "EGP", "not one"]).map(({ id }) => id);
  assert.deepEqual(ids.slice(0, 2), ["GBP", "EGP"]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, currenciesWith("", "en").length);
});

void test("inherited names cannot become preferred currencies", () => {
  assert.deepEqual(currenciesWith("constructor", "en", ["constructor"]), []);
  assert.deepEqual(currenciesWith("__proto__", "ar", ["__proto__"]), []);
});

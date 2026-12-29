// The prices typed for a model, as T3 Code's custom model prices read them.
import assert from "node:assert/strict";
import { test } from "node:test";
import ar from "../../../../locales/ar/app.json" with { type: "json" };
import en from "../../../../locales/en/app.json" with { type: "json" };
import { readPrices, typedOf } from "../../../../src/renderer/settings/usage/price-form.ts";

const typed = (input: string, output: string, cacheRead = "", cacheWrite = "") =>
  readPrices({ input, output, cacheRead, cacheWrite });

void test("a cache price left empty takes the price of the input, and a zero stays free", () => {
  assert.deepEqual(typed("2.5", "10"), {
    input: 2.5,
    output: 10,
    cacheRead: 2.5,
    cacheWrite: 2.5,
  });
  assert.deepEqual(typed("2.5", "10", "0", ".25"), {
    input: 2.5,
    output: 10,
    cacheRead: 0,
    cacheWrite: 0.25,
  });
});

void test("Arabic digits and a decimal comma are read", () => {
  assert.deepEqual(typed("٢٫٥", " 1,75 "), {
    input: 2.5,
    output: 1.75,
    cacheRead: 2.5,
    cacheWrite: 2.5,
  });
});

void test("a field that holds no price is named, and an empty one where a price is needed", () => {
  assert.deepEqual(typed("", ""), { wrong: ["input", "output"] });
  assert.deepEqual(typed("2", "-1", "free", "1e3"), {
    wrong: ["output", "cacheRead", "cacheWrite"],
  });
  assert.deepEqual(typed("100001", "1.2.3"), { wrong: ["input", "output"] });
});

void test("a comma that can part thousands is no price, so none is saved a thousand times too low", () => {
  assert.deepEqual(typed("100,000", "2,500", "١٠٠,٠٠٠"), {
    wrong: ["input", "output", "cacheRead"],
  });
  assert.deepEqual(typed("2,50", "٢٫٥٠", "0,125", "٢٫٥٠٠"), {
    input: 2.5,
    output: 2.5,
    cacheRead: 0.125,
    cacheWrite: 2.5,
  });
});

void test("the most a price can be is read as the hint writes it", () => {
  for (const { usage } of [en, ar]) {
    const [most = ""] = /\d[\d,.]*(?=[,،] )/u.exec(usage.price.wrong) ?? [];
    assert.deepEqual(typed(most, "1"), {
      input: 100_000,
      output: 1,
      cacheRead: 100_000,
      cacheWrite: 100_000,
    });
  }
});

void test("a price that was set fills the form, and none leaves it empty", () => {
  const price = { input: 1.25, output: 10, cacheRead: 0, cacheWrite: 1.25 };
  assert.deepEqual(readPrices(typedOf(price)), price);
  assert.deepEqual(typedOf(undefined), { input: "", output: "", cacheRead: "", cacheWrite: "" });
});

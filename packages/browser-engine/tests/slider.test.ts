import assert from "node:assert/strict";
import { test } from "node:test";
import { numberFor, type SliderWritten } from "../src/slider.ts";

// Made-up sliders only (AGENTS.md, rule 8).
const NONE = { min: null, max: null, step: null, value: null };
const on = (written: Partial<SliderWritten>, text: string) =>
  numberFor({ ...NONE, ...written }, text);
const off = (least: number, most: number, step?: number) => ({
  refused: "not_on_slider",
  least,
  most,
  ...(step === undefined ? {} : { step }),
});

void test("a slider shows the numbers from its least on, by its step", () => {
  const weeks = { min: "2", max: "12", step: "4" };
  assert.deepEqual(on(weeks, " 6 "), { number: "6" });
  assert.deepEqual(on(weeks, "10"), { number: "10" });
  for (const text of ["5", "12", "-2", "", "six", "6 weeks", "0x6", "6e0", "٦"])
    assert.deepEqual(on(weeks, text), off(2, 10, 4), text);
});

void test("a slider that says nothing, or no number, goes from 0 to 100 by 1", () => {
  assert.deepEqual(on({}, "100"), { number: "100" });
  assert.deepEqual(on({ min: "low", max: "", step: "0x10" }, "101"), off(0, 100, 1));
  assert.deepEqual(on({ step: "-5" }, "7"), { number: "7" });
  assert.deepEqual(on({ max: "1e002", step: "1e001" }, "15"), off(0, 100, 10));
  assert.deepEqual(on({ max: "1e-100" }, "20"), off(0, 0, 1));
  assert.deepEqual(on({ max: "1e400" }, "101"), off(0, 100, 1));
  // Its steps are counted from its first number, when it names no least one.
  assert.deepEqual(on({ max: "10", step: "4", value: "3" }, "7"), { number: "7" });
  assert.deepEqual(on({ max: "10", step: "4", value: "3" }, "4"), off(3, 7, 4));
});

void test("a slider with its ends reversed, or a step longer than it, shows one number", () => {
  assert.deepEqual(on({ min: "5", max: "1" }, "5"), { number: "5" });
  assert.deepEqual(on({ min: "5", max: "1" }, "1"), off(5, 5, 1));
  assert.deepEqual(on({ min: "0", max: "10", step: "20" }, "10"), off(0, 0, 20));
  // No step falls between its ends, so it shows any number there.
  const none = { value: "150", max: "100", step: "200" };
  assert.deepEqual(on(none, "7"), { number: "7" });
  assert.deepEqual(on(none, "150"), off(0, 100));
});

void test("a decimal is weighed as written, with no digit lost", () => {
  const rate = { min: "-1", max: "1", step: "0.1" };
  assert.deepEqual(on(rate, "0.30"), { number: "0.3" });
  assert.deepEqual(on(rate, "-0.7"), { number: "-0.7" });
  assert.deepEqual(on(rate, "-0"), { number: "0" });
  assert.deepEqual(on(rate, "0.35"), off(-1, 1, 0.1));
  assert.deepEqual(on({ step: "1" }, "1.00000000000000001"), off(0, 100, 1));
  assert.deepEqual(on({ step: "any" }, "1.5"), { number: "1.5" });
  assert.deepEqual(on({ step: "ANY", max: "1e35" }, "-1"), off(0, 1e35));
  // A browser takes a number too small for it for zero, and no step for one.
  assert.deepEqual(on({ min: "1e-400", max: "10" }, "5"), { number: "5" });
  assert.deepEqual(on({ max: "10", step: "1e-400" }, "0.5"), off(0, 10, 1));
});

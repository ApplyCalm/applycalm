// A box reads from the side of its first letter, also on a line that holds none yet.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inputDirection } from "../src/input-direction.ts";

void test("the first letter gives the direction, and an empty line after it keeps it", () => {
  assert.equal(inputDirection("> اقتباس\n\n"), "rtl");
  assert.equal(inputDirection("> اقتباس\n\nReact"), "rtl");
  assert.equal(inputDirection("> Quote\n\nاقتباس"), "ltr");
  assert.equal(inputDirection("(خريطة"), "rtl");
  assert.equal(inputDirection("42 Map"), "ltr");
  for (const word of ["שלום", "ܫܠܡܐ", "ދިވެހި", "ﷺ"]) assert.equal(inputDirection(word), "rtl");
  for (const word of ["Привет", "नमस्ते", "你好"]) assert.equal(inputDirection(word), "ltr");
});

void test("a box without a letter keeps the page's own direction", () => {
  for (const text of ["", "(", "2026", "  -", "٢٣"]) assert.equal(inputDirection(text), undefined);
});

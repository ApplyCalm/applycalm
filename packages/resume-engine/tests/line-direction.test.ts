// The direction a line of a CV runs in, on the card and in the printed page, from its letters and
// its sheet's direction (Next 343, Next 345).
import assert from "node:assert/strict";
import { test } from "node:test";
import { lineDirection } from "../src/line-direction.ts";

void test("a line whose letters are all of the other direction takes that direction", () => {
  assert.equal(lineDirection("Cut the map's first paint from 4 s to 2 s.", "rtl"), "ltr");
  assert.equal(lineDirection("اختصرت زمن ظهور الخريطة من 4 ثوان إلى ثانيتين.", "ltr"), "rtl");
});

void test("a line with letters of both directions keeps its sheet's", () => {
  assert.equal(lineDirection("WebGL: بنيت أدوات الخرائط للسعاة.", "rtl"), "rtl");
  assert.equal(lineDirection("TypeScript · تصميم الواجهات", "rtl"), "rtl");
  assert.equal(lineDirection("أطلس لومن: Built the courier map tools.", "ltr"), "ltr");
});

void test("a line in its sheet's own letters, or with no letter at all, keeps its sheet's", () => {
  assert.equal(lineDirection("بنيت محرك الخرائط.", "rtl"), "rtl");
  assert.equal(lineDirection("Built the map renderer.", "ltr"), "ltr");
  assert.equal(lineDirection("2021 – 2024", "rtl"), "rtl");
  assert.equal(lineDirection("", "ltr"), "ltr");
});

void test("a line of another right-to-left script, such as Syriac or Thaana, runs right to left", () => {
  assert.equal(lineDirection("ܫܠܡܐ.", "rtl"), "rtl");
  assert.equal(lineDirection("ދިވެހި.", "ltr"), "rtl");
  assert.equal(lineDirection("ܫܠܡܐ سلام.", "rtl"), "rtl");
});

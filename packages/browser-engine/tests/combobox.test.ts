import assert from "node:assert/strict";
import { test } from "node:test";
import { isTextFillableInput, isUnsafeOptionText } from "../src/combobox.ts";

void test("isTextFillableInput accepts only text-like input controls", () => {
  assert.equal(isTextFillableInput("input", undefined), true);
  assert.equal(isTextFillableInput("INPUT", "text"), true);
  assert.equal(isTextFillableInput("input", "search"), true);
  assert.equal(isTextFillableInput("input", "email"), true);
  assert.equal(isTextFillableInput("input", "checkbox"), false);
  assert.equal(isTextFillableInput("input", "radio"), false);
  assert.equal(isTextFillableInput("input", "file"), false);
  assert.equal(isTextFillableInput("input", "submit"), false);
  assert.equal(isTextFillableInput("div", undefined), false);
});

void test("isUnsafeOptionText refuses sensitive or odd-character groups and options while allowing Bank industry options", () => {
  assert.equal(isUnsafeOptionText(["Location"], "London, UK"), false);
  assert.equal(isUnsafeOptionText(["المدينة"], "الرياض، السعودية"), false);
  assert.equal(isUnsafeOptionText(["Industry"], "Bank"), false);
  assert.equal(isUnsafeOptionText(["القطاع"], "بنك"), false);
  assert.equal(isUnsafeOptionText(["Bank name"], "Cedar Bank"), true);
  assert.equal(isUnsafeOptionText(["Extra details", "Bank details"], "Cedar Bank"), true);
  assert.equal(isUnsafeOptionText(["Details", "Passport"], "Number"), true);
  assert.equal(isUnsafeOptionText(["Details"], "Passport number"), true);
  assert.equal(isUnsafeOptionText(["Choose"], "London\u200b, UK"), true);
  assert.equal(isUnsafeOptionText(["Choose\u200f"], "London, UK"), true);
});

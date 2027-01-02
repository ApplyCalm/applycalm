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

void test("isUnsafeOptionText checks each option source separately, keeps odd chars, and allows Bank industry options", () => {
  assert.equal(isUnsafeOptionText(["Location"], ["London, UK"]), false);
  // The question beside a button, and the name of the list it opens.
  assert.equal(isUnsafeOptionText(["Choose one", "Birth", "Month"], []), true);
  assert.equal(isUnsafeOptionText(["المدينة"], ["الرياض، السعودية"]), false);
  assert.equal(isUnsafeOptionText(["Industry"], ["Bank"]), false);
  assert.equal(isUnsafeOptionText(["القطاع"], ["بنك"]), false);
  assert.equal(isUnsafeOptionText(["Bank name"], ["Cedar Bank"]), true);
  assert.equal(isUnsafeOptionText(["Extra details", "Bank details"], ["Cedar Bank"]), true);
  assert.equal(isUnsafeOptionText(["Details", "Passport"], ["Select this option", "Number"]), true);
  assert.equal(isUnsafeOptionText(["Number", "Passport"], ["A12345"]), true);
  assert.equal(isUnsafeOptionText(["الرقم", "جواز السفر"], ["A12345"]), true);
  assert.equal(isUnsafeOptionText(["Passport", "Number"], []), true);
  assert.equal(isUnsafeOptionText(["Details"], ["Item", "Passport number"]), true);
  assert.equal(isUnsafeOptionText(["Ba\uFEFFnk name"], ["Cedar"]), true);
  assert.equal(isUnsafeOptionText(["Choose"], ["London\u200b, UK"]), true);
  assert.equal(isUnsafeOptionText(["Choose\u200f"], ["London, UK"]), true);
});

void test("isUnsafeOptionText inspects writtenOf strings without losing the Bank option exemption", () => {
  assert.equal(isUnsafeOptionText(["Location"], ["London, UK"], [" London, UK "]), false);
  assert.equal(isUnsafeOptionText(["Industry"], ["Bank"], [" Bank "]), false);
  assert.equal(isUnsafeOptionText(["القطاع"], ["بنك"], [" بنك "]), false);
  assert.equal(isUnsafeOptionText(["Extra"], ["Cedar"], ["Bank details"]), true);
  assert.equal(isUnsafeOptionText(["Extra"], ["Cedar"], ["Ba\uFEFFnk"]), true);
});

/** Whether `words` are unsafe as an option, as the words its page wrote for it, and as a group around it. */
const places = (words: string) => [
  isUnsafeOptionText(["City"], [words]),
  isUnsafeOptionText(["City"], ["Kyiv"], [words]),
  isUnsafeOptionText([words], ["Kyiv"]),
];

// Which words read so stands in guard/cyrillic-i.test.ts. "I" and "i" are Latin in each word here.
void test("isUnsafeOptionText reads a Latin i in a Cyrillic word of an option, its written words and its groups as a field's words are read", () => {
  for (const words of ["Ваше мiсто", "Чернiгiв"])
    assert.deepEqual([words, places(words)], [words, [false, false, false]]);
  // Odd for another reason, or private in this spelling.
  for (const words of ["ВIС", "Ваше мiсто\u200B", "Iдентифiкацiйний код"])
    assert.deepEqual([words, places(words)], [words, [true, true, true]]);
  assert.equal(isUnsafeOptionText(["Номер", "Посвiдчення особи"], ["АВ 12"]), true);
});

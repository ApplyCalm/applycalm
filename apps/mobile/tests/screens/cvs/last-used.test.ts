import { equal } from "node:assert/strict";
import { test } from "node:test";
import { lastUsed } from "../../../src/screens/cvs/last-used.ts";
import { wordsIn } from "../../../src/words.ts";

const now = new Date(2026, 11, 27, 9).getTime();
const says = (at: Date | null, language: "en" | "ar" = "en") =>
  lastUsed(wordsIn(language).t, { at: at === null ? null : at.toISOString(), now, language });

void test("a CV says when an application last used it, by the day", () => {
  equal(says(null), "Not used yet");
  equal(says(new Date(2026, 11, 27, 1)), "Last used today");
  equal(says(new Date(2026, 11, 26, 23)), "Last used yesterday");
  equal(says(new Date(2026, 10, 3)), "Last used on November 3");
  equal(says(new Date(2025, 10, 3)), "Last used on November 3, 2025");
});

void test("the computer's clock can be ahead of the phone's", () => {
  equal(says(new Date(2026, 11, 28)), "Last used today");
});

void test("the day is in the app's language with the digits it shows elsewhere", () => {
  equal(says(new Date(2026, 10, 3), "ar"), "آخر استخدام 3 نوفمبر");
});

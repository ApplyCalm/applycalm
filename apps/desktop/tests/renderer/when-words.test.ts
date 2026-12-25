// A moment in the words of a sentence, on a button and after "until", in both languages.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../locales/ar/app.json" with { type: "json" };
import en from "../../locales/en/app.json" with { type: "json" };
import type { Locale } from "../../src/renderer/format.ts";
import { whenWords } from "../../src/renderer/when-words.ts";

const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { app: en }, ar: { app: ar } },
  ns: ["app"],
  defaultNS: "app",
  fallbackLng: false,
  interpolation: { escapeValue: false },
});
// Friday 25 December 2026, late in the evening of this computer's own clock.
const NOW = new Date(2026, 11, 25, 23, 30);
const read = (language: "en" | "ar", at: Date) => {
  const locale: Locale = language === "ar" ? "ar-u-nu-latn" : language;
  const { when, short, point, until } = whenWords(i18n.getFixedT(language), at, NOW, locale);
  // Intl puts a narrow space before AM.
  return [when, short, point, until].map((words) => words.replaceAll(/\s/gu, " "));
};

void test("a time of today is the time alone", () => {
  const at = new Date(2026, 11, 25, 4, 1);
  assert.deepEqual(read("en", at), ["at 4:01 AM", "at 4:01 AM", "4:01 AM", "4:01 AM"]);
  const words = "الساعة 4:01 ص";
  assert.deepEqual(read("ar", at), [words, words, words, "4:01 ص"]);
});

void test("another day within a week goes by its name, tomorrow within the hour as well", () => {
  const near = "Saturday at 12:10 AM";
  assert.deepEqual(read("en", new Date(2026, 11, 26, 0, 10)), [near, near, near, "Saturday"]);
  const at = new Date(2026, 11, 28, 9, 2);
  const monday = "Monday at 9:02 AM";
  assert.deepEqual(read("en", at), [monday, monday, monday, "Monday"]);
  const words = "يوم الاثنين الساعة 9:02 ص";
  assert.deepEqual(read("ar", at), [words, "الاثنين 9:02 ص", words, "الاثنين"]);
});

void test("a day a week off or more goes by its date, as its name is today's too", () => {
  const at = new Date(2027, 0, 1, 9, 2);
  const date = "on January 1 at 9:02 AM";
  assert.deepEqual(read("en", at), [date, date, "January 1 at 9:02 AM", "January 1"]);
  const words = "يوم 1 يناير الساعة 9:02 ص";
  assert.deepEqual(read("ar", at), [words, "1 يناير 9:02 ص", words, "1 يناير"]);
});

void test("a line never breaks between a time and its AM or PM", () => {
  const at = new Date(2026, 11, 28, 15, 45);
  for (const [language, locale, time] of [
    ["en", "en", "3:45 PM"],
    ["ar", "ar-u-nu-latn", "3:45 م"],
  ] as const) {
    const { when, short, point } = whenWords(i18n.getFixedT(language), at, NOW, locale);
    const whole = time.replace(" ", "\u{a0}");
    for (const words of [when, short, point]) assert.ok(words.endsWith(whole), words);
  }
});

// How Settings words a usage limit: how long it counts, how much is used and when it resets.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../../locales/ar/app.json" with { type: "json" };
import en from "../../../../locales/en/app.json" with { type: "json" };
import { limitWords } from "../../../../src/renderer/settings/providers/limit-words.ts";

const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { app: en }, ar: { app: ar } },
  ns: ["app"],
  defaultNS: "app",
  fallbackLng: false,
  interpolation: { escapeValue: false },
});
const t = i18n.getFixedT("en");
// The person's own noon, so the words are the same in every time zone.
const NOW = new Date(2026, 11, 3, 12);
const later = (hours: number) => new Date(2026, 11, 3, 12 + hours).toISOString();

void test("a limit of hours that resets today says the time alone", () => {
  assert.match(
    limitWords(t, { minutes: 300, usedPercent: 62, resetsAt: later(5) }, "en", NOW),
    /^Limit for 5 hours: 62% used\. Resets at 5:00\sPM\.$/u,
  );
});

void test("a limit of days counts days, and names the day it resets", () => {
  assert.match(
    limitWords(t, { minutes: 10_080, usedPercent: 8, resetsAt: later(72) }, "en", NOW),
    /^Limit for 7 days: 8% used\. Resets on Dec 6, 2026, 12:00\sPM\.$/u,
  );
});

void test("what the tool left out stays out", () => {
  assert.equal(limitWords(t, { minutes: null, usedPercent: 100 }, "en", NOW), "Limit: 100% used.");
});

void test("Arabic takes the digits the person chose", () => {
  const words = limitWords(
    i18n.getFixedT("ar"),
    { minutes: 300, usedPercent: 62 },
    "ar-u-nu-arab",
    NOW,
  );
  assert.match(words, /٥/u);
  assert.match(words, /٦٢/u);
});

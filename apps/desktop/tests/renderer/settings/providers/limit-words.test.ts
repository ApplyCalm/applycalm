// How Settings words a usage limit: how long it counts, how much is used and when it resets.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../../locales/ar/app.json" with { type: "json" };
import en from "../../../../locales/en/app.json" with { type: "json" };
import {
  heardWords,
  limitWords,
  windowsAt,
} from "../../../../src/renderer/settings/providers/limit-words.ts";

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
    /^Every 5 hours: 62% used\. Resets at 5:00\sPM\.$/u,
  );
});

void test("a limit of days counts days, and names the day it resets", () => {
  assert.match(
    limitWords(t, { minutes: 10_080, usedPercent: 8, resetsAt: later(72) }, "en", NOW),
    /^Every 7 days: 8% used\. Resets Sunday at 12:00\sPM\.$/u,
  );
});

void test("what the tool left out stays out", () => {
  assert.equal(limitWords(t, { minutes: null, usedPercent: 100 }, "en", NOW), "Limit: 100% used.");
});

void test("a limit that is not reached never says 100%", () => {
  assert.equal(limitWords(t, { minutes: null, usedPercent: 99.6 }, "en", NOW), "Limit: 99% used.");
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

void test("a limit past its reset is left out, as its use began again", () => {
  const over = { minutes: 300, usedPercent: 100, resetsAt: later(0) };
  const ahead = { minutes: 10_080, usedPercent: 41, resetsAt: later(1) };
  const untold = { minutes: null, usedPercent: 12 };
  assert.deepEqual(windowsAt([over, ahead, untold], NOW), [ahead, untold]);
});

const told = (hours: number) => ({ minutes: 300, usedPercent: 62, heardAt: later(hours) });
void test("limits told at one time say it once, and at different times each say theirs", () => {
  const once = heardWords(t, [told(-1), told(-1)], "en", NOW);
  assert.match(once.all ?? "", /^As of 11:00\sAM, when the agent last worked\.$/u);
  assert.equal(once.each, undefined);
  const apart = heardWords(t, [told(-1), told(-24)], "en", NOW);
  assert.equal(apart.all, undefined);
  assert.match(apart.each?.[0] ?? "", /^As of 11:00\sAM\.$/u);
  assert.match(apart.each?.[1] ?? "", /^As of .+ at 12:00\sPM\.$/u);
});

// What Background activity offers and says on each system, in both languages. Windows tells
// nothing of its energy saver, so there no word and no choice may speak of low power mode.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import type { Locale } from "../../../src/renderer/format.ts";
import {
  heldOn,
  profilesOn,
  rulesInWords,
  type System,
} from "../../../src/renderer/settings/background-words.ts";
import { type BackgroundRules, rulesOf } from "../../../src/shared/background.ts";

const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { app: en }, ar: { app: ar } },
  ns: ["app"],
  defaultNS: "app",
  fallbackLng: false,
  interpolation: { escapeValue: false },
});
const LOCALES = { en: "en", ar: "ar-u-nu-latn" } as const satisfies Record<string, Locale>;
const words = (language: "en" | "ar", rules: BackgroundRules, system: System) =>
  rulesInWords(i18n.getFixedT(language), rules, system, LOCALES[language]);
const offered = (language: "en" | "ar", system: System) =>
  profilesOn(system).map((profile) => words(language, rulesOf(profile), system));
const OWN: BackgroundRules = { locked: false, lowPower: true, battery: false, checkDays: 3 };

void test("each profile says how often it checks and what the check waits for", () => {
  const all = [
    "Every day. Waits while the screen is locked or low power mode is on.",
    "Every day. Waits while the screen is locked.",
    "Every 3 days. Waits while the screen is locked, low power mode is on, or the computer is on battery.",
  ];
  assert.deepEqual(offered("en", "mac"), all);
  assert.deepEqual(offered("en", "other"), all);
  assert.deepEqual(offered("ar", "mac"), [
    "كل يوم. يؤجَّل إذا كانت الشاشة مقفلة أو كان وضع الطاقة المنخفضة قيد التشغيل.",
    "كل يوم. يؤجَّل إذا كانت الشاشة مقفلة.",
    "كل 3 أيام. يؤجَّل إذا كانت الشاشة مقفلة أو كان وضع الطاقة المنخفضة قيد التشغيل أو كان الحاسوب يعمل على البطارية.",
  ]);
});

void test("Windows offers only the profiles that differ there, and no word of low power mode", () => {
  assert.deepEqual(profilesOn("windows"), ["balanced", "battery-saver"]);
  assert.deepEqual(offered("en", "windows"), [
    "Every day. Waits while the screen is locked.",
    "Every 3 days. Waits while the screen is locked or the computer is on battery.",
  ]);
  for (const system of ["mac", "windows", "other"] as const)
    for (const language of ["en", "ar"] as const)
      assert.equal(new Set(offered(language, system)).size, profilesOn(system).length);
  for (const line of offered("ar", "windows")) assert.doesNotMatch(line, /المنخفضة/u);
});

void test("the days are written in the digits the person chose", () => {
  const line = rulesInWords(i18n.getFixedT("ar"), OWN, "windows", "ar-u-nu-arab");
  assert.equal(line, "كل ٣ أيام.");
});

void test("the choice that holds is a profile, or the person's own rules", () => {
  assert.equal(heldOn("performance", "mac"), "performance");
  assert.equal(heldOn(OWN, "mac"), "own");
  // Brought from a Mac, Performance does on Windows what Balanced does there.
  assert.equal(heldOn("performance", "windows"), "balanced");
  assert.equal(
    heldOn({ ...rulesOf("battery-saver"), lowPower: false }, "windows"),
    "battery-saver",
  );
  assert.equal(heldOn({ ...OWN, lowPower: false }, "windows"), "own");
});

void test("the person's own rules are written out, without a wait that does nothing", () => {
  assert.equal(words("en", OWN, "mac"), "Every 3 days. Waits while low power mode is on.");
  assert.equal(words("en", OWN, "windows"), "Every 3 days.");
  assert.equal(words("en", { ...OWN, lowPower: false, checkDays: 7 }, "mac"), "Every 7 days.");
  const opened = { ...rulesOf("balanced"), checkDays: 0 } as const;
  assert.equal(words("en", opened, "mac"), "Only when I open the application.");
  assert.equal(words("ar", opened, "mac"), "عند فتح الطلب فقط.");
});

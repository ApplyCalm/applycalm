// What the person looks for, in parts: from the box they write in, and from their preferences.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { WISH_MAX, WISHES_MAX } from "../../../src/shared/find-jobs.ts";
import { partsOf, wishesOf, withWishes } from "../../../src/renderer/find/wishes.ts";

const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { app: en }, ar: { app: ar } },
  ns: ["app"],
  defaultNS: "app",
  fallbackLng: false,
  interpolation: { escapeValue: false },
});
const tongue = (language: "en" | "ar") => ({
  t: i18n.getFixedT(language),
  language,
  locale: language === "ar" ? ("ar-u-nu-latn" as const) : language,
});

void test("the job preferences give one wish for the role, one for the place and one for the pay", () => {
  const salary = { low: 70_000, currency: "EUR", per: "year" as const };
  const given = { roles: ["Frontend engineer", "UI engineer"], places: ["Berlin"], remote: true };
  assert.deepEqual(wishesOf({ ...given, salary }, tongue("en")), [
    "Frontend engineer or UI engineer",
    "Berlin or remote",
    "From €70,000 a year",
  ]);
  assert.deepEqual(wishesOf({ roles: [], places: ["القاهرة"], remote: true }, tongue("ar")), [
    `القاهرة أو ${ar.findJobs.remote}`,
  ]);
  assert.deepEqual(wishesOf({ roles: [], places: [], remote: false }, tongue("en")), []);
  assert.deepEqual(wishesOf(undefined, tongue("en")), []);
});

void test("a comma inside a number of any script parts nothing", () => {
  assert.deepEqual(partsOf("From 70,000, Berlin"), ["From 70,000", "Berlin"]);
  assert.deepEqual(partsOf("من ٧٠,٠٠٠, القاهرة"), ["من ٧٠,٠٠٠", "القاهرة"]);
  assert.deepEqual(partsOf("۷۰،۰۰۰، تهران"), ["۷۰،۰۰۰", "تهران"]);
});

void test("more names than one wish holds are cut at a whole name", () => {
  const places = Array.from({ length: 50 }, (_, at) => `Long city name ${String(at)}`);
  const [wish = ""] = wishesOf({ roles: [], places, remote: false }, tongue("en"));
  assert.ok(wish.length <= WISH_MAX && wish.length > WISH_MAX - 30);
  assert.match(wish, /or Long city name \d+$/u);
});

void test("a comma starts a new part, and the one inside a number does not", () => {
  assert.deepEqual(partsOf("Frontend jobs in Berlin,  no agencies , from €70,000"), [
    "Frontend jobs in Berlin",
    "no agencies",
    "from €70,000",
  ]);
  assert.deepEqual(partsOf("واجهات أمامية، عن بُعد؛ القاهرة\n"), [
    "واجهات أمامية",
    "عن بُعد",
    "القاهرة",
  ]);
  assert.deepEqual(partsOf("前端，柏林"), ["前端", "柏林"]);
  assert.deepEqual(partsOf(" , ,"), []);
});

void test("a part written twice counts once, and one too many or too long is not taken", () => {
  assert.deepEqual(withWishes(["Berlin"], ["remote", "Berlin"]), ["Berlin", "remote"]);
  const full = Array.from({ length: WISHES_MAX }, (_, at) => `Wish ${String(at)}`);
  assert.equal(withWishes(full, ["one more"]), "most");
  assert.deepEqual(withWishes(full, ["Wish 1"]), full);
  assert.equal(withWishes([], ["x".repeat(WISH_MAX + 1)]), "tooLong");
});

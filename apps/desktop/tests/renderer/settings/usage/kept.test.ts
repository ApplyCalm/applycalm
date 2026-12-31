// Which choice of how long the counts are kept deletes some, and what each choice is called.
import assert from "node:assert/strict";
import { test } from "node:test";
import { startMainI18n } from "../../../../src/main/main-i18n.ts";
import { keptWords, shortens } from "../../../../src/renderer/settings/usage/kept.ts";
import { USAGE_KEPT_DAYS } from "../../../../src/shared/usage.ts";

const i18n = await startMainI18n("en");

const named = (language: "en" | "ar") =>
  USAGE_KEPT_DAYS.map((days) => keptWords(i18n.getFixedT(language), days, language));

void test("a shorter time deletes counts, and a longer or the same one does not", () => {
  const shorter = USAGE_KEPT_DAYS.map((kept) =>
    USAGE_KEPT_DAYS.filter((next) => shortens(kept, next)),
  );
  assert.deepEqual(shorter, [[], [30], [30, 92], [30, 92, 365]]);
});

void test("each time is called as a person would say it", () => {
  assert.deepEqual(named("en"), ["30 days", "3 months", "1 year", "No limit"]);
  assert.deepEqual(named("ar").slice(1), ["3 أشهر", "سنة واحدة", "بلا حد"]);
  assert.equal(keptWords(i18n.getFixedT("ar"), 92, "ar-u-nu-arab"), "٣ أشهر");
});

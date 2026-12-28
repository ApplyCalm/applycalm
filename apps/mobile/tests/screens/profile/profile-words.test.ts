import { equal } from "node:assert/strict";
import { test } from "node:test";
import { jobYears, salaryWords } from "../../../src/screens/profile/profile-words.ts";
import { wordsIn } from "../../../src/words.ts";

const plain = (text: string | undefined) => text?.replaceAll(/[\u2066-\u2069]/g, "");

const says = (salary: Parameters<typeof salaryWords>[1], language: "en" | "ar" = "en") =>
  plain(salaryWords(wordsIn(language).t, salary, language));

void test("a job says its years, also one an import left without either", () => {
  const { t } = wordsIn("en");
  equal(jobYears(t, { from: 2019, to: 2022 }), "From 2019 to 2022");
  equal(jobYears(t, { from: 2022 }), "Since 2022");
  equal(jobYears(t, { to: 2019 }), "2019");
  equal(jobYears(t, {}), undefined);
});

void test("the pay is said with its currency and period, from either end or both", () => {
  const pay = { currency: "GBP", per: "year" } as const;
  equal(says({ ...pay, low: 30_000, high: 42_000 }), "From 30,000 to 42,000 GBP a year");
  equal(says({ ...pay, low: 30_000, per: "month" }), "From 30,000 GBP a month");
  equal(says({ ...pay, high: 42_000 }), "Up to 42,000 GBP a year");
  equal(says({ ...pay, high: 42_000 }, "ar"), "حتى 42,000 GBP سنويًا");
  equal(says(pay), undefined);
});

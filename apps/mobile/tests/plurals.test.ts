// The engine of the phone brings no plural rules, and i18next would then say "2 دقيقة".
import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../src/languages.ts";
import { formOf, OwnPlurals } from "../src/plurals.ts";
import { wordsIn } from "../src/words.ts";

void test("every count has the form that Unicode's rules give it, in both languages", () => {
  for (const language of LANGUAGES) {
    const rules = new Intl.PluralRules(language);
    for (let count = 0; count < 1300; count += 1)
      assert.equal(formOf(language, count), rules.select(count), `${language} ${count}`);
    assert.deepEqual(
      [...new OwnPlurals(language).resolvedOptions().pluralCategories].toSorted(),
      [...rules.resolvedOptions().pluralCategories].toSorted(),
    );
  }
});

void test("the words of a count are right on an engine without plural rules", () => {
  const theirs = Object.getOwnPropertyDescriptor(Intl, "PluralRules");
  assert(theirs !== undefined);
  Reflect.deleteProperty(Intl, "PluralRules");
  try {
    const said = [1, 2, 4, 11].map((count) => wordsIn("ar").t("time.waitingMinutes", { count }));
    assert.deepEqual(said, [
      "ينتظر منذ دقيقة",
      "ينتظر منذ دقيقتين",
      "ينتظر منذ 4 دقائق",
      "ينتظر منذ 11 دقيقة",
    ]);
    assert.equal(wordsIn("en").t("time.waitingMinutes", { count: 1 }), "Waiting for 1 minute");
  } finally {
    Object.defineProperty(Intl, "PluralRules", theirs);
  }
});

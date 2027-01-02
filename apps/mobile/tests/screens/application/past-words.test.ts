import assert from "node:assert/strict";
import { test } from "node:test";
import { pastWords } from "../../../src/screens/application/past-words.ts";
import { wordsIn } from "../../../src/words.ts";

void test("a step has the desktop's words, and one this phone does not know has none", () => {
  const { t } = wordsIn("en");
  assert.equal(pastWords(t, "readJob"), t("feed.readJob"));
  assert.equal(pastWords(t, "siteRefused"), "You said this is not the employer’s site");
  assert.equal(pastWords(t, "aStepOfALaterBuild"), undefined);
  assert.equal(pastWords(t, "constructor"), undefined);
});

void test("the phone names how it knows that the application was sent, in both languages", () => {
  for (const language of ["en", "ar"] as const) {
    const { t } = wordsIn(language);
    const [arrived, marked] = [pastWords(t, "arrived"), pastWords(t, "markedApplied")];
    assert.ok(arrived !== undefined && marked !== undefined && arrived !== marked, language);
  }
  const { t } = wordsIn("en");
  assert.equal(pastWords(t, "arrived"), "The site said your application arrived");
  assert.equal(pastWords(t, "markedApplied"), "You marked it as applied");
});

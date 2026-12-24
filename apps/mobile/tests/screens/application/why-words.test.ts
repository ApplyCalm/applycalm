import assert from "node:assert/strict";
import { test } from "node:test";
import { RunEndReason } from "@applycalm/core/run-events";
import { whyWords } from "../../../src/screens/application/why-words.ts";
import { wordsIn } from "../../../src/words.ts";

void test("every reason a run ends for has its own words, and a later one is not made up", () => {
  for (const language of ["en", "ar"] as const) {
    const { t } = wordsIn(language);
    const unknown = t("job.why.unknown");
    // Its next step waits for Continue and may have asked nothing, so it claims no need.
    assert.equal(whyWords(t, null), t("run.endedWhy.notStarted"));
    assert.equal(whyWords(t, "aReasonOfALaterBuild"), unknown);
    assert.equal(whyWords(t, "constructor"), unknown);
    // "Here" and "this computer" would mean the phone.
    const phone = language === "en" ? /\bhere\b|this computer/ : /هنا|هذا الحاسوب|لهذا الحاسوب/;
    for (const reason of RunEndReason.literals)
      assert.doesNotMatch(whyWords(t, reason), phone, reason);
    for (const reason of RunEndReason.literals)
      assert.doesNotMatch(whyWords(t, reason), new RegExp(`^${unknown}$|[{}]`), reason);
  }
});

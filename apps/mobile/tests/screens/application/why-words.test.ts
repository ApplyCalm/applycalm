import assert from "node:assert/strict";
import { test } from "node:test";
import { RunEndReason } from "@applycalm/core/run-events";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { whyWords } from "../../../src/screens/application/why-words.ts";
import { wordsIn } from "../../../src/words.ts";

void test("every reason a run ends for has its own words, and a later one is not made up", () => {
  for (const language of ["en", "ar"] as const) {
    const { t } = wordsIn(language);
    const { job, run, feed, errors } = language === "ar" ? ar : en;
    const local = new Set([
      ...Object.values(job.why),
      ...Object.values(run.endedWhy),
      feed.postingClosed,
      errors.openCodeCleanup,
    ]);
    const unknown = t("job.why.unknown");
    // Its next step waits for Continue and may have asked nothing, so it claims no need.
    assert.equal(whyWords(t, null), t("run.endedWhy.notStarted"));
    assert.equal(whyWords(t, "aReasonOfALaterBuild"), unknown);
    assert.equal(whyWords(t, "constructor"), unknown);
    // "Here" and "this computer" would mean the phone.
    const phone = language === "en" ? /\bhere\b|this computer/ : /هنا|هذا الحاسوب|لهذا الحاسوب/;
    assert.equal(whyWords(t, "noCv"), t("job.why.noCv"));
    assert.equal(whyWords(t, "piEffort"), t("job.why.effort"));
    for (const reason of [...RunEndReason.literals, "noCv"]) {
      const text = whyWords(t, reason);
      assert.ok(text.trim() && local.has(text), reason);
      assert.doesNotMatch(text, phone, reason);
      assert.doesNotMatch(text, new RegExp(`^${unknown}$|[{}]`), reason);
    }
  }
});

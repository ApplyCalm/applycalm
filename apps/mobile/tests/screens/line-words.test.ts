import assert from "node:assert/strict";
import { test } from "node:test";
import ar from "../../locales/ar/app.json" with { type: "json" };
import en from "../../locales/en/app.json" with { type: "json" };

void test("the words over Continue speak of the rows that wait for it, as others start without it", () => {
  for (const { line } of [en, ar])
    assert.ok(line.afterRestart.includes(line.notStarted), line.afterRestart);
  // A row also waits for it when the phone that had started it was removed, with the app open.
  assert.doesNotMatch(en.line.afterRestart, /closed/u);
  assert.doesNotMatch(ar.line.afterRestart, /أُغلق/u);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { pastWords } from "../../../src/screens/application/past-words.ts";
import { wordsIn } from "../../../src/words.ts";

void test("a step has the desktop's words, and one this phone does not know has none", () => {
  const { t } = wordsIn("en");
  assert.equal(pastWords(t, "readJob"), t("feed.readJob"));
  assert.equal(pastWords(t, "siteRefused"), "You said this is not the employer's site");
  assert.equal(pastWords(t, "aStepOfALaterBuild"), undefined);
  assert.equal(pastWords(t, "constructor"), undefined);
});

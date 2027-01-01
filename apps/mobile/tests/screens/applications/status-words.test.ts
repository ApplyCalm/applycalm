// The names of the statuses, which the chips, the rows and the sheet share.
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusWords } from "../../../src/screens/applications/status-words.ts";
import { LANGUAGES } from "../../../src/languages.ts";
import { wordsIn } from "../../../src/words.ts";

for (const language of LANGUAGES)
  void test(`in ${language}, each status has a name that no other one has`, () => {
    const names = Object.values(statusWords(wordsIn(language).t));
    assert.equal(new Set(names).size, names.length);
  });

void test("a posting that closed first is no application of the person's that ended", () => {
  const names = statusWords(wordsIn("en").t);
  assert.deepEqual([names.closed, names.archived], ["Posting closed", "Archived"]);
});

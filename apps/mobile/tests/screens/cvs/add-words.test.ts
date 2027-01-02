import { equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { addWords } from "../../../src/screens/cvs/add-words.ts";
import { wordsIn } from "../../../src/words.ts";

void test("the list offers a file from this phone only where the computer takes one", () => {
  const { t } = wordsIn("en");
  const there = "To add a CV, open CVs in ApplyCalm on your computer.";
  equal(addWords(t, { takes: false, makes: false }), there);
  const takes = addWords(t, { takes: true, makes: false });
  ok(takes.startsWith(there) && takes.includes("a file from this phone"));
  // Where the page has a button for a new CV, its words name no way at the computer.
  const makes = addWords(t, { takes: true, makes: true });
  ok(makes.includes("another file from this phone") && !makes.includes("on your computer"));
});

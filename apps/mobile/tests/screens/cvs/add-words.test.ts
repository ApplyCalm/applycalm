import { equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { addWords } from "../../../src/screens/cvs/add-words.ts";
import { wordsIn } from "../../../src/words.ts";

void test("the list offers a file from this phone only where the computer takes one", () => {
  const { t } = wordsIn("en");
  const there = "To add a CV, open CVs in ApplyCalm on your computer.";
  equal(addWords(t, false), there);
  ok(addWords(t, true).startsWith(there) && addWords(t, true).includes("a file from this phone"));
});

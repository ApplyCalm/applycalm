// The search ac_experience_search and ac_qa_lookup share. Their own tests cover what each reads.
import { deepEqual } from "node:assert/strict";
import { test } from "node:test";
import { byWords } from "../../src/tools/word-search.ts";

const SAVED = [
  { id: 1, text: "Maps for couriers" },
  { id: 2, text: "Paper maps of the harbour" },
  { id: 3, text: "ＨＯＵＳＥ plants" },
  { id: 4, text: "Tea house" },
];
const found = (query: string) => byWords(SAVED, query, ({ text }) => text).map(({ id }) => id);

void test("the item with the most words of the query comes first, and a tie stays in saved order", () => {
  deepEqual(found("paper MAPS"), [2, 1]);
  deepEqual(found("  house\n"), [3, 4]);
});

void test("a query of spaces alone gives every item", () => {
  deepEqual(found(" "), [1, 2, 3, 4]);
});

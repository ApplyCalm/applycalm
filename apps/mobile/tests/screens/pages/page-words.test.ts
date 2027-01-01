// What a screen reader says of a page of a CV's file. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageWords } from "../../../src/screens/pages/page-words.ts";
import { wordsIn } from "../../../src/words.ts";

const AT = { at: 2, of: 3 };
for (const [language, page, first, silent] of [
  ["en", "Page 2 of 3", "the first page", "your computer"],
  ["ar", "الصفحة 2 من 3", "الصفحة الأولى", "حاسوبك"],
] as const)
  void test(`in ${language}, a page is heard in its words, or says where they are`, () => {
    const { t } = wordsIn(language);
    assert.equal(pageWords(t, { text: "Rana Example" }, AT), `${page}. Rana Example`);
    const elsewhere = pageWords(t, { text: "", onFirst: true }, AT);
    assert(elsewhere.startsWith(page) && elsewhere.includes(first), elsewhere);
    // An older computer does not say where, and nor does one for the person's own file.
    const unread = pageWords(t, { text: "" }, AT);
    assert(unread.startsWith(page) && unread.includes(silent), unread);
  });

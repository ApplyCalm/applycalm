// Find in PDF: which pages hold the words, and which of a page's runs of text to mark, as T3
// Code's pdfLayout.ts does (browser-panels.md row 304).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  pdfFindIncludes,
  pdfFindMatchRuns,
  pdfPageText,
} from "../../../src/renderer/cvs/pdf-find.ts";

const ltr = (text: string) => ({ text, dir: "ltr" });
const rtl = (text: string) => ({ text, dir: "rtl" });

void test("every run a match spans is marked when a word is split across runs", () => {
  const runs = [ltr("Quarter"), ltr("ly outlook"), ltr(" for Q3")];
  assert.deepEqual(pdfFindMatchRuns(runs, "quarterly OUTLOOK"), [true, true, false]);
});

void test("a page holds the words the marks find, across lines and a hyphen that ends one", () => {
  const page = "Q3 quarterly\noutlook ahead, the quar-\nterly report";
  assert.equal(pdfFindIncludes(page, "Quarterly  OUTLOOK"), true);
  assert.equal(pdfFindIncludes(page, "quarterly report"), true);
  assert.equal(pdfFindIncludes(page, "bud-get"), false);
  assert.equal(pdfFindIncludes(page, " "), false);
  assert.equal(pdfFindIncludes("ΟΣ", "οσ"), true);
  assert.deepEqual(pdfFindMatchRuns([ltr("Ο"), ltr("Σ")], "ΟΣ"), [true, true]);
});

void test("Arabic letters a PDF holds in their printed forms match the letters typed", () => {
  // "ﻣﺼﻤﻢ" is "مصمم" (designer) in the presentation forms a printed PDF can hold.
  assert.equal(pdfFindIncludes("ﻣﺼﻤﻢ واجهات", "مصمم"), true);
  assert.deepEqual(pdfFindMatchRuns([rtl("ﻤﻢ"), rtl("ﻣﺼ"), ltr(" "), rtl("واجهات")], "مصمم"), [
    true,
    true,
    false,
    false,
  ]);
});

void test("a right-to-left line's runs, which PDF.js gives from the left, are read from the right", () => {
  // "مايا حداد", then the next line, as PDF.js reads a printed CV: a glyph or two a run, and each
  // line's runs from its left end. A date keeps its figures in the order they are read.
  const name = [rtl("اد"), rtl("ﺪ"), rtl("ﺣ"), ltr(" "), rtl("ﺎ"), rtl("ﻳ"), rtl("ﺎ"), rtl("ﻣ")];
  const dates = [ltr("2022"), ltr(" "), rtl("ﻰ"), rtl("ﻟ"), rtl("إ"), ltr(" "), ltr("2019")];
  const runs = [...name, ltr("\n"), ...dates];
  const marked = (query: string) =>
    pdfFindMatchRuns(runs, query).flatMap((hit, at) => (hit ? [at] : []));
  assert.deepEqual(marked("حداد"), [0, 1, 2]);
  assert.deepEqual(marked("مايا حداد"), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(marked("2019 إلى"), [11, 12, 13, 14, 15]);
  assert.deepEqual(marked("حداد 2022"), []);
  const items = runs.map(({ text, dir }) => ({ str: text, dir, hasEOL: false }));
  assert.equal(pdfFindIncludes(pdfPageText(items), "2019 إلى 2022"), true);
});

void test("a page's text joins its runs and ends each line the PDF ends", () => {
  assert.equal(
    pdfPageText([
      { str: "Maya", dir: "ltr", hasEOL: true },
      { type: "beginMarkedContent" },
      { str: "Haddad", dir: "ltr", hasEOL: false },
    ]),
    "Maya\nHaddad",
  );
});

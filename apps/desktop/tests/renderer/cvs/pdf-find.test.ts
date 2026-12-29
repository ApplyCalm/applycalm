// Find in PDF: which of a page's text items to mark, as T3 Code's pdfLayout.ts does
// (browser-panels.md row 304). A page holds the words when any item is marked. The Arabic rows are
// PDF.js's items of the CV that print-cvs.ts prints, with a made-up person.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { PdfTextItem } from "@applycalm/resume-engine/pdf-lines";
import { pagesWith, pdfFindHits } from "../../../src/renderer/cvs/pdf-find.ts";
import { PDF_MS } from "../../../src/renderer/pdf-time.ts";

const at = (str: string, dir: string, place: readonly number[]): PdfTextItem => ({
  str,
  dir,
  transform: [1, 0, 0, 1, place[0] ?? 0, place[1] ?? 0],
  width: place[2] ?? 0,
  height: place[3] ?? 0,
  hasEOL: false,
});
const rtl = (str: string, ...place: number[]) => at(str, "rtl", place);
const ltr = (str: string, ...place: number[]) => at(str, "ltr", place);

const marked = (items: readonly PdfTextItem[], query: string) =>
  pdfFindHits(items, query).flatMap((hit, index) => (hit ? [index] : []));

const NAME = [
  rtl("اد", 480.9, 779.7, 12.9, 18),
  rtl("ﺪ", 493.7, 779.7, 10.2, 18),
  rtl("ﺣ", 503.9, 779.7, 11.6, 18),
  ltr(" ", 515.5, 779.7, 5.7, 0),
  rtl("ﺎ", 519.7, 779.7, 5, 18),
  rtl("ﻳ", 524.8, 779.7, 4.8, 18),
  rtl("ﺎ", 529.6, 779.7, 5, 18),
  rtl("ﻣ", 534.6, 779.7, 8.9, 18),
];
const CONTACT = [
  { ...ltr("", 459.6, 746), hasEOL: true },
  ltr("maya@example.com", 459.6, 746, 83.9, 9),
  ltr("+44 7700 900481", 375.3, 746, 74.3, 9),
  rtl("رت", 336.2, 746, 5.2, 9),
  rtl("ﺴ", 341.4, 746, 7.4, 9),
  rtl("ﺸ", 348.8, 746, 7.4, 9),
  rtl("ﻧ", 356.3, 746, 2.3, 9),
  rtl("ﺎ", 358.5, 746, 2.4, 9),
  rtl("ﻣ", 361, 746, 4.3, 9),
];
const JOB = [
  { ...ltr("", 487.5, 668.9), hasEOL: true },
  rtl("ت", 487.5, 668.9, 8.6, 10),
  rtl("ﺎ", 496.1, 668.9, 2.8, 10),
  rtl("ﻬ", 498.9, 668.9, 4.9, 10),
  rtl("ﺟ", 503.7, 668.9, 6.4, 10),
  rtl("وا", 510.2, 668.9, 7, 10),
  ltr(" ", 517.1, 668.9, 3.1, 0),
  rtl("رة", 519.5, 668.9, 7.3, 10),
  ltr("ّ", 527.6, 670, 0, 10),
  rtl("ﻮ", 526.8, 668.9, 4.7, 10),
  rtl("ﻄ", 531.5, 668.9, 7.1, 10),
  rtl("ﻣ", 538.6, 668.9, 5, 10),
  ltr("Corvid Studio", 419.6, 668.9, 60, 10),
  ltr("2022", 355.6, 668.9, 21.6, 9),
  ltr(" ", 377.2, 668.9, 2.8, 0),
  rtl("ىل", 379.3, 668.9, 6.5, 9),
  rtl("إ", 385.9, 668.9, 2, 9),
  ltr(" ", 387.9, 668.9, 2.8, 0),
  ltr("2019", 390, 668.9, 21.6, 9),
];

void test("every item a match spans is marked, as PDF.js splits an Arabic word into glyphs", () => {
  assert.deepEqual(marked(NAME, "حداد"), [0, 1, 2]);
  assert.deepEqual(marked(NAME, "مايا حداد"), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(marked(NAME, "حداد مايا"), []);
});

void test("words apart in a right-to-left line are found in the order the CV reads them", () => {
  const page = [...NAME, ...CONTACT, ...JOB];
  const from = NAME.length;
  assert.deepEqual(marked(page, "maya@example.com +44"), [from + 1, from + 2]);
  assert.deepEqual(marked(page, "900481 maya"), []);
  const job = from + CONTACT.length;
  assert.deepEqual(marked(page, "مطوّرة واجهات corvid studio 2019"), [
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((index) => job + index),
    job + 18,
  ]);
  assert.deepEqual(marked(page, "studio 2022"), []);
});

void test("a match runs across line ends and a hyphen that ends a line between letters", () => {
  const page = [
    ltr("Q3 quarterly", 51, 700, 60, 10),
    { ...ltr("outlook ahead, the quar-", 51, 686, 120, 10), hasEOL: true },
    ltr("terly report", 51, 672, 60, 10),
  ];
  assert.deepEqual(marked(page, "Quarterly  OUTLOOK"), [0, 1]);
  assert.deepEqual(marked(page, "quarterly report"), [1, 2]);
  assert.deepEqual(marked(page, "bud-get"), []);
  assert.deepEqual(marked(page, " "), []);
});

void test("case, final sigma and curly quotes fold as typed", () => {
  assert.deepEqual(marked([ltr("Ο", 51, 700, 8, 10), ltr("Σ", 59, 700, 8, 10)], "οσ"), [0, 1]);
  assert.deepEqual(marked([ltr("Rana’s CV", 51, 700, 50, 10)], "rana's"), [0]);
});

void test("a search gives the pages that hold the words, and ends once a page takes too long", async () => {
  const words = ["The first page", "Another one", "The last page"];
  const textOf = async (page: number) => [ltr(words[page] ?? "", 51, 700, 60, 10)];
  const search = { pages: words.length, live: () => true };
  assert.deepEqual(await pagesWith("page", { ...search, textOf }), [0, 2]);
  assert.equal(await pagesWith("page", { ...search, textOf, live: () => false }), undefined);

  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const reached = Promise.withResolvers<void>();
    const stuck = (page: number) => {
      if (page === 0) return textOf(page);
      reached.resolve();
      return new Promise<never>(() => undefined);
    };
    const searching = pagesWith("page", { ...search, textOf: stuck });
    await reached.promise;
    mock.timers.tick(PDF_MS);
    await assert.rejects(searching, /too long/u);
  } finally {
    mock.timers.reset();
  }
});

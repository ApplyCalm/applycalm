// A PDF page's text in reading order, for the CV import and for find in the PDF. The rows are
// PDF.js's text items of the Arabic CV that print-cvs.ts prints, with a made-up person.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type PdfTextItem, pdfReading } from "../src/pdf-lines.ts";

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
// PDF.js ends a line with an empty item it puts where the next line starts.
const end = (x: number, y: number): PdfTextItem => ({ ...ltr("", x, y), hasEOL: true });

const text = (items: readonly PdfTextItem[]) =>
  pdfReading(items)
    .map((piece) => piece.text)
    .join("")
    .normalize("NFKC");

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
const TITLE = [
  end(483.6, 763.2),
  rtl("ت", 483.6, 763.2, 9.2, 11),
  rtl("ﺎ", 492.8, 763.2, 3, 11),
  rtl("ﻬ", 495.7, 763.2, 5.1, 11),
  rtl("ﺟ", 500.9, 763.2, 7, 11),
  rtl("وا", 507.8, 763.2, 7.5, 11),
  ltr(" ", 515.3, 763.2, 3.5, 0),
  rtl("رة", 517.9, 763.2, 7.8, 11),
  ltr("ّ", 526.6, 764.2, 0, 11),
  rtl("ﻮ", 525.7, 763.2, 4.9, 11),
  rtl("ﻄ", 530.6, 763.2, 7.6, 11),
  rtl("ﻣ", 538.2, 763.2, 5.3, 11),
];

void test("a right-to-left line reads from its right edge, a mark after the letter it sits on", () => {
  assert.equal(text([...NAME, ...TITLE]), "مايا حداد\n\nمطوّرة واجهات");
});

void test("left-to-right words apart in a right-to-left line keep the order they are read in", () => {
  // The CV's contact line holds the email, the phone and the city, read from the right. The
  // ligature "رت" is a glyph PDF.js gives backwards, which the text alone cannot tell.
  const contact = [
    end(459.6, 746),
    ltr("maya@example.com", 459.6, 746, 83.9, 9),
    ltr("+44 7700 900481", 375.3, 746, 74.3, 9),
    rtl("رت", 336.2, 746, 5.2, 9),
    rtl("ﺴ", 341.4, 746, 7.4, 9),
    rtl("ﺸ", 348.8, 746, 7.4, 9),
    rtl("ﻧ", 356.3, 746, 2.3, 9),
    rtl("ﺎ", 358.5, 746, 2.4, 9),
    rtl("ﻣ", 361, 746, 4.3, 9),
  ];
  assert.equal(text(contact), "\nmaya@example.com +44 7700 900481 مانشسرت");
  // A job: its title, the employer and the years, as "2019 إلى 2022" reads.
  const job = [
    ...TITLE.slice(1).map((item) => ({
      ...item,
      transform: [1, 0, 0, 1, item.transform[4] ?? 0, 668.9],
    })),
    ltr("Corvid Studio", 419.6, 668.9, 60, 10),
    ltr("2022", 355.6, 668.9, 21.6, 9),
    ltr(" ", 377.2, 668.9, 2.8, 0),
    rtl("ىل", 379.3, 668.9, 6.5, 9),
    rtl("إ", 385.9, 668.9, 2, 9),
    ltr(" ", 387.9, 668.9, 2.8, 0),
    ltr("2019", 390, 668.9, 21.6, 9),
  ];
  assert.equal(text(job), "مطوّرة واجهات Corvid Studio 2019 إىل 2022");
});

void test("a blank item with no width inside a word adds no space", () => {
  const cut = [
    rtl("ﻃ", 474.1, 652.4, 6.8, 10),
    rtl("إ", 480.9, 652.4, 2.2, 10),
    ltr(" ", 483.2, 652.4, 3.1, 0),
    rtl("ﺖ", 485.5, 652.4, 9.2, 10),
    rtl("ﻗ", 494.7, 652.4, 4.5, 10),
    rtl("و", 499.2, 652.4, 4.5, 10),
    ltr(" ", 503.8, 652.4, 3.1, 0),
    rtl("ﺖ", 506.1, 652.4, 9.2, 10),
    rtl("ﺼ", 515.3, 652.4, 8.6, 10),
    ltr("ّ", 524, 656.9, 0, 10),
    ltr(" ", 523.9, 652.4, 0, 0),
    rtl("ﻠ", 523.9, 652.4, 3.1, 10),
    rtl("ﻗ", 527, 652.4, 4.5, 10),
  ];
  assert.equal(text(cut), "قلّصت وقت إط");
});

void test("a left-to-right line keeps PDF.js's order, and reads an Arabic word in it from the right", () => {
  const line = [
    ltr("Frontend engineer", 51, 653.7, 84, 10),
    ltr(" ", 135, 653.7, 10.7, 0),
    ltr("Corvid Studio", 143, 653.7, 60, 10),
    ltr(" ", 203, 653.7, 10.7, 0),
    rtl("ﺪ", 213, 653.7, 5.7, 10),
    rtl("ﺣ", 218.7, 653.7, 6.4, 10),
    ltr("2009", 230, 653.7, 21.6, 9),
    { ...ltr("Built the kit.", 63, 637.2, 60, 10), hasEOL: true },
    ltr("Cut the time.", 63, 622.9, 55, 10),
  ];
  assert.equal(
    text(line),
    "Frontend engineer Corvid Studio حد 2009\nBuilt the kit.\nCut the time.",
  );
});

void test("each piece names the item it came from, and a space or line end the reading adds names none", () => {
  // The empty item that ends the first line leaves a blank line, as a new block starts there.
  const pieces = pdfReading([
    ltr("2019", 390, 668.9, 21.6, 9),
    rtl("ﻄ", 531.5, 668.9, 7.1, 10),
    rtl("ﻣ", 538.6, 668.9, 5, 10),
    end(51, 600),
    ltr("Leeds", 51, 600, 30, 10),
  ]);
  assert.deepEqual(
    pieces.map((piece) => [piece.text, piece.item]),
    [
      ["ﻣ", 2],
      ["ﻄ", 1],
      [" ", -1],
      ["2019", 0],
      ["\n", -1],
      ["\n", -1],
      ["Leeds", 4],
    ],
  );
});

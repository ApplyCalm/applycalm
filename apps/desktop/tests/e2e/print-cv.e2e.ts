import assert from "node:assert/strict";
import { test } from "node:test";
import { textOf } from "@applycalm/resume-engine/extract";
import { CV_TEMPLATES } from "@applycalm/resume-engine/templates";
import { linesOf } from "../../../../packages/resume-engine/tests/long-cvs.ts";
import {
  pagesOf,
  type PrintedPage,
} from "../../../../packages/resume-engine/tests/printed-page.ts";
import { LIMIT } from "./app.ts";
import { PRINT_CVS, WIDE_WORD } from "./print-cvs.ts";
import { printed } from "./print-run.ts";
import { assertInOrder } from "./read-back.ts";

const pageCount = (pdf: Uint8Array) =>
  [
    ...Buffer.from(pdf)
      .toString("latin1")
      .matchAll(/\/Type\s*\/Page(?!s)/g),
  ].length;

void test(
  "an English CV prints as text a reader gets whole and in order, over two pages",
  LIMIT,
  async () => {
    const cv = PRINT_CVS.english;
    const pdf = await printed("english");
    assert.equal(pageCount(pdf), 2);
    const [experience, education] = cv.sections;
    assert.ok(experience !== undefined && education !== undefined);
    // A job's title, organisation and dates read as one line, so a reader keeps them together.
    const jobs = [...experience.entries, ...education.entries].flatMap((entry) => [
      `${entry.title} ${entry.org} ${entry.dates}`,
      ...entry.bullets,
    ]);
    assertInOrder(await textOf({ kind: "pdf", bytes: pdf }), [
      cv.name,
      cv.title,
      ...cv.contact,
      cv.summary,
      experience.heading,
      ...jobs.slice(0, -1),
      education.heading,
      ...jobs.slice(-1),
      cv.skillsHeading,
      ...cv.skills,
    ]);
  },
);

void test("text from the profile prints as text, never as markup", LIMIT, async () => {
  const text = await textOf({ kind: "pdf", bytes: await printed("hostile") });
  assert.match(text, /Wrote <b>bold<\/b> & <img src="https:\/\/example\.com\/x\.png">/);
});

void test(
  "an English line in an Arabic CV prints in its own direction, so a reader gets its full stop at its end",
  LIMIT,
  async () => {
    const cv = PRINT_CVS.mixed;
    const entries = cv.sections.flatMap((section) => section.entries);
    // As the CV card shows them, with the head's org and a skill that end in a mark (Next 345).
    assertInOrder(await textOf({ kind: "pdf", bytes: await printed("mixed") }), [
      cv.title,
      cv.summary,
      ...entries.flatMap((entry) => [entry.org, ...entry.bullets.slice(0, 1)]),
      ...cv.skills,
    ]);
  },
);

void test("an Arabic CV prints in the Arabic face the page carries", LIMIT, async () => {
  const pdf = Buffer.from(await printed("arabic")).toString("latin1");
  assert.match(pdf, /\/BaseFont\s*\/[A-Z]{6}\+IBMPlexSansArabic/);
  assert.match(pdf, /\/BaseFont\s*\/[A-Z]{6}\+IBMPlexSans-/);
});

const textIn = async (pdf: Uint8Array) =>
  (await textOf({ kind: "pdf", bytes: pdf })).replace(/\s+/g, " ").trim();

const linesUnder = (entry: { readonly org: string; readonly bullets: readonly string[] }) => [
  entry.org,
  ...entry.bullets,
];

for (const template of CV_TEMPLATES) {
  void test(
    `in ${template}, a reader gets a long English CV and a bare one whole, and nothing more`,
    LIMIT,
    async () => {
      for (const name of ["long", "bare"] as const)
        assert.equal(
          await textIn(await printed(name, template)),
          linesOf(PRINT_CVS[name]).join(" "),
        );
    },
  );

  // PDF.js misreads some Arabic words of any PDF Chromium prints (spikes/arabic-pdf), so an Arabic
  // CV also gets a DOCX. A template must not make that worse.
  void test(
    `in ${template}, a reader gets of an Arabic CV what it gets of Classic, and each English line whole`,
    LIMIT,
    async () => {
      for (const name of ["longArabic", "bareArabic"] as const) {
        const cv = PRINT_CVS[name];
        const text = await textIn(await printed(name, template));
        assert.equal(text, await textIn(await printed(name)));
        const latin = [...cv.contact, ...cv.sections.flatMap((s) => s.entries.flatMap(linesUnder))];
        const lines = latin.filter((line) => !/\p{Script=Arabic}/u.test(line));
        assert.ok(lines.length > 2);
        assertInOrder(text, lines);
      }
    },
  );
}

/**
 * What the pages draw past the sides of their text, by half a point or more. A heading's line runs
 * from one side to the other, and the pages of a CV share their sides.
 */
function pastTheSides(pages: readonly PrintedPage[]) {
  const [line] = pages
    .flatMap((page) => page.shapes)
    .toSorted((a, b) => b.x[1] - b.x[0] - (a.x[1] - a.x[0]));
  if (line === undefined) throw new Error("The CV has no heading with a line");
  const [from, to] = line.x;
  return pages
    .flatMap((page) => [...page.texts, ...page.shapes])
    .filter(({ x }) => x[0] < from - 0.5 || x[1] > to + 0.5);
}

const typeOf = (pages: readonly PrintedPage[], text: string) =>
  pages[0]?.texts.find((drawn) => drawn.text === text)?.size;

for (const template of CV_TEMPLATES) {
  void test(
    `in ${template}, every line and every list's dot prints whole, inside the sides of the text`,
    LIMIT,
    async () => {
      for (const name of ["english", "mixed", "long", "longArabic"] as const)
        assert.deepEqual(pastTheSides(await pagesOf(await printed(name, template))), [], name);
    },
  );

  // Chromium makes the whole CV smaller to fit a line that is too wide, and cuts one that starts
  // at the page's other side.
  void test(
    `in ${template}, a hyphenated name wider than the page breaks, and the CV keeps its size`,
    LIMIT,
    async () => {
      for (const [wide, usual] of [
        ["wideName", "english"],
        ["wideNameArabic", "arabic"],
      ] as const) {
        const pages = await pagesOf(await printed(wide, template));
        assert.deepEqual(pastTheSides(pages), [], wide);
        const [email = ""] = PRINT_CVS[wide].contact;
        const size = typeOf(await pagesOf(await printed(usual, template)), email);
        assert.ok(size !== undefined);
        assert.equal(typeOf(pages, email), size, wide);
        const drawn = pages.flatMap((page) => page.texts.map((text) => text.text)).join("");
        assert.ok(drawn.includes(WIDE_WORD), wide);
      }
    },
  );

  void test(`in ${template}, no page ends at a heading`, LIMIT, async () => {
    const pages = await pagesOf(await printed("sections", template));
    assert.ok(pages.length > 3);
    const feet = pages.map((page) => page.texts.toSorted((a, b) => a.y[0] - b.y[0])[0]?.text);
    assert.deepEqual(
      feet.filter((text) => text === undefined || text.startsWith("Part ")),
      [],
    );
  });
}

void test("Compact puts a long CV on fewer pages than Classic does", LIMIT, async () => {
  const [classic, compact] = [await printed("long"), await printed("long", "compact")];
  assert.deepEqual([pageCount(classic), pageCount(compact)], [3, 2]);
});

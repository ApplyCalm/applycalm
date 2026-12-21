import assert from "node:assert/strict";
import { test } from "node:test";
import { textOf } from "@applycalm/resume-engine/extract";
import { LIMIT } from "./app.ts";
import { PRINT_CVS } from "./print-cvs.ts";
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

import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { cvDocx } from "../src/docx.ts";
import { textOf } from "../src/extract.ts";
import type { PrintableCv } from "../src/print.ts";
import { CV_TEMPLATES } from "../src/templates.ts";
import { linesOf, LONG_CVS } from "./long-cvs.ts";

// Made-up data only (AGENTS.md, rule 8).
const ENGLISH: PrintableCv = {
  template: "clean-classic",
  language: "en",
  direction: "ltr",
  name: "Rana Example",
  title: "Support engineer",
  contact: ["rana@example.com", "+44 7700 900999", "Alexandria"],
  summary: "Support engineer who writes the help pages people read first.",
  skillsHeading: "Skills",
  skills: ["Writing", "SQL"],
  sections: [
    {
      heading: "Experience",
      entries: [
        {
          title: "Support engineer",
          org: "Orchard Lane",
          dates: "2021 to now",
          bullets: ["Answered billing questions for 2,000 shops.", "Wrote the help pages."],
        },
      ],
    },
    {
      heading: "Education",
      entries: [
        { title: "BA English", org: "University of Leeds", dates: "2017 to 2020", bullets: [] },
      ],
    },
  ],
};

const ARABIC: PrintableCv = {
  template: "clean-classic",
  language: "ar",
  direction: "rtl",
  name: "مايا حداد",
  title: "مطوّرة واجهات",
  contact: ["maya@example.com", "+44 7700 900481", "مانشستر"],
  summary: "مطوّرة واجهات لديها ست سنوات من الخبرة في أنظمة التصميم، وقادت مؤخرًا مكتبة المكوّنات.",
  skillsHeading: "المهارات",
  skills: ["TypeScript", "إتاحة الوصول"],
  sections: [
    {
      heading: "الخبرة",
      entries: [
        {
          title: "مطوّرة واجهات",
          org: "Corvid Studio",
          dates: "2019 إلى 2022",
          bullets: ["قلّصت وقت إطلاق صفحة جديدة من أسبوعين إلى أربعة أيام."],
        },
      ],
    },
  ],
};

// The characters XML 1.0 refuses.
// oxlint-disable-next-line no-control-regex
const NOT_IN_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;

/** One file of the DOCX, found by its local header as the ZIP spec lays it out. */
function partOf(docx: Uint8Array, wanted: string): string {
  const view = Buffer.from(docx);
  let at = 0;
  while (view.readUInt32LE(at) === 0x04034b50) {
    const size = view.readUInt32LE(at + 18);
    const nameLength = view.readUInt16LE(at + 26);
    const start = at + 30 + nameLength + view.readUInt16LE(at + 28);
    if (view.toString("utf8", at + 30, at + 30 + nameLength) === wanted)
      return inflateRawSync(view.subarray(start, start + size)).toString("utf8");
    at = start + size;
  }
  throw new Error(`The DOCX has no ${wanted}`);
}

function assertInOrder(text: string, lines: readonly string[]) {
  const flat = text.replace(/\s+/g, " ");
  let from = 0;
  for (const line of lines) {
    const at = flat.indexOf(line, from);
    assert.ok(at >= from, `"${line}" is missing or out of order in: ${flat}`);
    from = at + line.length;
  }
}

const spaced = (text: string) => text.replace(/\s+/g, " ").trim();

for (const template of CV_TEMPLATES)
  void test(`in ${template}, a reader gets a long CV and a bare one back whole, in either language`, async () => {
    for (const written of Object.values(LONG_CVS)) {
      const text = await textOf({ kind: "docx", bytes: cvDocx({ ...written, template }) });
      assert.equal(spaced(text), spaced(linesOf(written).join(" ")));
    }
  });

void test("no template puts a table, a picture or a text box in the file", () => {
  for (const template of CV_TEMPLATES) {
    const document = partOf(cvDocx({ ...ENGLISH, template }), "word/document.xml");
    assert.doesNotMatch(document, /<w:(?:tbl|drawing|pict|object|txbxContent|cols)\b/);
  }
});

void test("each template has its own sizes, and Modern its own colour, in Word's own styles", () => {
  const styles = CV_TEMPLATES.map((template) =>
    partOf(cvDocx({ ...ENGLISH, template }), "word/styles.xml"),
  );
  const sizes = styles.map((style) => /<w:rPrDefault>.*?<w:sz w:val="(\d+)"/.exec(style)?.[1]);
  assert.deepEqual(sizes, ["20", "18", "20"]);
  assert.deepEqual(
    styles.map((style) => style.includes('<w:color w:val="008080"/>')),
    [false, false, true],
  );
  for (const style of styles) assert.match(style, /w:styleId="Heading1"><w:name w:val="heading 1"/);
});

for (const [language, word] of [
  ["Arabic", "مطوّرة "],
  ["Hebrew", "מהנדסת "],
] as const)
  void test(`a Latin name in ${language} keeps a run of its own, left to right`, async () => {
    const title = `${word}React Native`;
    const docx = cvDocx({ ...ARABIC, title });
    const document = partOf(docx, "word/document.xml");
    const runOf = (text: string) =>
      document.split("<w:r>").find((run) => run.includes(`>${text}</w:t>`)) ?? "";
    assert.match(runOf(word), /<w:rtl\/>/);
    assert.notEqual(runOf("React Native"), "");
    assert.doesNotMatch(runOf("React Native"), /<w:rtl\/>/);
    assertInOrder(await textOf({ kind: "docx", bytes: docx }), [title]);
  });

void test("an Arabic CV's paragraphs run right to left, and an English CV's do not", () => {
  const arabic = partOf(cvDocx(ARABIC), "word/document.xml");
  const paragraphs = arabic.match(/<w:p>/g)?.length ?? 0;
  assert.ok(paragraphs > 0);
  assert.equal(arabic.match(/<w:bidi\/>/g)?.length, paragraphs);
  assert.doesNotMatch(partOf(cvDocx(ENGLISH), "word/document.xml"), /<w:bidi\/>/);
});

/** The paragraph of the DOCX that starts with `text`. */
const paragraphOf = (cv: PrintableCv, text: string) =>
  partOf(cvDocx(cv), "word/document.xml")
    .split("<w:p>")
    .find((paragraph) => paragraph.includes(`>${text}`)) ?? "";

void test("a line in the other language runs its own way from the sheet's start, as on the PDF", async () => {
  const title = "Frontend engineer.";
  const summary = "Six years of design systems.";
  const mixed = { ...ARABIC, title, summary };
  for (const text of [title, summary]) {
    assert.doesNotMatch(paragraphOf(mixed, text), /<w:bidi\/>/);
    assert.match(paragraphOf(mixed, text), /<w:jc w:val="end"\/><\/w:pPr>/);
  }
  assert.match(paragraphOf(mixed, ARABIC.name), /<w:bidi\/>/);
  assert.doesNotMatch(paragraphOf(mixed, ARABIC.name), /<w:jc/);
  // An Arabic name on an English CV starts at the left as the lines under it do.
  assert.match(paragraphOf({ ...ENGLISH, name: ARABIC.name }, ARABIC.name), /<w:bidi\/>.*w:jc/);
  assert.equal(
    spaced(await textOf({ kind: "docx", bytes: cvDocx(mixed) })),
    spaced(linesOf(mixed).join(" ")),
  );
});

void test("an English line under a job keeps its marker on an Arabic CV's side, and its run left to right", () => {
  const bullet = "Cut a page's launch to four days.";
  const [section] = ARABIC.sections;
  const [entry] = section?.entries ?? [];
  assert.ok(section !== undefined && entry !== undefined);
  const sections = [{ ...section, entries: [{ ...entry, bullets: [bullet] }] }];
  const paragraph = paragraphOf({ ...ARABIC, sections }, "Cut a page");
  assert.match(paragraph, /<w:bidi\/>/);
  assert.doesNotMatch(paragraph, /<w:jc|<w:rtl/);
});

void test("the digits of an Arabic line after a Latin name run with the line, and a phone's do not", () => {
  const summary = "استخدمت Excel ٢٠٢٠–٢٠٢٤.";
  const cv = { ...ARABIC, summary, contact: ["٠١٠٠ ١٢٣ ٤٥٦٧"] };
  const runs = partOf(cvDocx(cv), "word/document.xml").split("<w:r>");
  const runOf = (text: string) => runs.find((run) => run.includes(`>${text}</w:t>`)) ?? "";
  assert.match(runOf(" ٢٠٢٠–٢٠٢٤."), /<w:rtl\/>/);
  assert.notEqual(runOf("٠١٠٠ ١٢٣ ٤٥٦٧"), "");
  assert.doesNotMatch(runOf("٠١٠٠ ١٢٣ ٤٥٦٧"), /<w:rtl\/>/);
});

void test("an Arabic line that starts with a word in another alphabet keeps its run right to left", () => {
  const summary = "Москва مدينة كبيرة.";
  const runs = partOf(cvDocx({ ...ARABIC, summary }), "word/document.xml").split("<w:r>");
  assert.match(runs.find((run) => run.includes("Москва")) ?? "", /<w:rtl\/>/);
});

void test("a tab parts each piece of a line, so an Arabic line keeps its phone and email apart", () => {
  const document = partOf(cvDocx(ARABIC), "word/document.xml");
  const pieces = ARABIC.contact.length - 1 + ARABIC.skills.length - 1 + 2;
  assert.equal(document.match(/<w:tab\/>/g)?.length, pieces);
  assert.match(document, /maya@example\.com<\/w:t><\/w:r><w:r><w:t[^>]*>\s*<\/w:t><w:tab\/>/);
});

void test("the headings and bullets carry Word's own styles, which parsers look for", () => {
  const document = partOf(cvDocx(ENGLISH), "word/document.xml");
  const paragraphs = document.split("</w:p>");
  const paragraph = (text: string) => paragraphs.find((part) => part.includes(text)) ?? "";
  assert.match(paragraph("Rana Example"), /<w:pStyle w:val="Title"\/>.*Rana Example/);
  assert.match(paragraph("Experience"), /<w:pStyle w:val="Heading1"\/>.*Experience/);
  assert.match(paragraph("Answered billing questions"), /<w:numPr>.*Answered billing questions/);
});

void test("text from the profile stays text, and cannot close the XML around it", async () => {
  const hostile = '</w:t></w:r><w:r><w:t>Hired & "trusted"';
  const docx = cvDocx({ ...ENGLISH, summary: hostile });
  assert.match(partOf(docx, "word/document.xml"), /&lt;\/w:t&gt;&lt;\/w:r&gt;/);
  assertInOrder(await textOf({ kind: "docx", bytes: docx }), [hostile]);
});

void test("a control character pasted into the profile does not break the file", async () => {
  const docx = cvDocx({ ...ENGLISH, summary: "Support\u0007 engineer\u0000\uFFFE\uFFFF" });
  // mammoth reads past such a character, and Word refuses the file, so the XML itself is checked.
  assert.doesNotMatch(partOf(docx, "word/document.xml"), NOT_IN_XML);
  assertInOrder(await textOf({ kind: "docx", bytes: docx }), ["Support engineer"]);
});

void test("the file's title is the person's name", () => {
  assert.match(partOf(cvDocx(ENGLISH), "docProps/core.xml"), /<dc:title>Rana Example<\/dc:title>/);
});

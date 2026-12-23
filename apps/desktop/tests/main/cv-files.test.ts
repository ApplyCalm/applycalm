import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { openCvImport } from "../../src/main/cv-files.ts";
import { CV_FILE_BYTES_MAX, CV_FILES_MAX } from "../../src/shared/import.ts";

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test files.
const fixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
  "packages",
  "resume-engine",
  "tests",
  "fixtures",
);
const file = (name: string, as = name) => ({
  name: as,
  bytes: new Uint8Array(readFileSync(join(fixtures, name))),
});

void test("a PDF and a DOCX are read, and the page sees each file's name, kind and size only", async () => {
  const run = openCvImport();
  const shown = await run.add([file("cv.pdf", "rana.pdf"), file("cv.docx", "رنا.docx")]);
  assert.deepEqual(
    shown.map(({ name, kind, state }) => ({ name, kind, state })),
    [
      { name: "rana.pdf", kind: "pdf", state: "read" },
      { name: "رنا.docx", kind: "docx", state: "read" },
    ],
  );
  assert.equal(shown[0]?.size, readFileSync(join(fixtures, "cv.pdf")).length);
  assert.ok(shown.every((row) => !("text" in row)));
  const texts = run.read();
  assert.deepEqual(
    texts.map((read) => read.name),
    ["rana.pdf", "رنا.docx"],
  );
  assert.match(texts[0]?.text ?? "", /Rana Example/);
  assert.deepEqual(texts[0]?.bytes, file("cv.pdf").bytes, "the file is kept as the person gave it");
  assert.equal(texts[1]?.kind, "docx");
});

void test("a PDF with no text is kept apart, so the person can be told it holds only pictures", async () => {
  const run = openCvImport();
  const [row] = await run.add([file("blank.pdf", "scan.pdf")]);
  assert.equal(row?.state, "pictures");
  assert.deepEqual(run.read(), []);
});

void test("a file is judged by its first bytes, not its name", async () => {
  const run = openCvImport();
  const named = await run.add([
    file("cv.docx", "really-a-docx.pdf"),
    { name: "notes.pdf", bytes: new TextEncoder().encode("Just some notes") },
  ]);
  assert.deepEqual(
    named.map(({ kind, state }) => ({ kind, state })),
    [
      { kind: "docx", state: "read" },
      { kind: undefined, state: "notCv" },
    ],
  );
});

/** The start of a ZIP that names one entry, as a spreadsheet or a Word file names its parts. */
const zipOf = (entry: string) =>
  new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new TextEncoder().encode(`....${entry}....`)]);

void test("a ZIP that is not a DOCX, such as a spreadsheet or a Pages file, is not a CV", async () => {
  const run = openCvImport();
  const shown = await run.add([
    { name: "budget.xlsx", bytes: zipOf("xl/workbook.xml") },
    { name: "portfolio.pages", bytes: zipOf("Index/Document.iwa") },
  ]);
  assert.deepEqual(
    shown.map(({ kind, state }) => ({ kind, state })),
    [
      { kind: undefined, state: "notCv" },
      { kind: undefined, state: "notCv" },
    ],
  );
});

void test("a second file of a name the import holds is turned away unread", async () => {
  const run = openCvImport();
  await run.add([file("cv.pdf", "rana.pdf")]);
  const shown = await run.add([file("cv.docx", "rana.pdf")]);
  assert.deepEqual(
    shown.map(({ name, state }) => ({ name, state })),
    [
      { name: "rana.pdf", state: "read" },
      { name: "rana.pdf", state: "added" },
    ],
  );
  assert.equal(run.read().length, 1);
});

void test("a damaged PDF is shown as not opened, and gives the agent no text", async () => {
  const run = openCvImport();
  const damaged = new TextEncoder().encode("%PDF-1.7\nthis is not the rest of a PDF");
  const [row] = await run.add([{ name: "damaged.pdf", bytes: damaged }]);
  assert.equal(row?.state, "unopened");
  assert.deepEqual(run.read(), []);
});

void test("a removed file is gone from the list and from what the agent reads", async () => {
  const run = openCvImport();
  const [first] = await run.add([file("cv.pdf", "a.pdf")]);
  await run.add([file("cv.docx", "b.docx")]);
  assert.ok(first !== undefined);
  const left = run.remove(first.id);
  assert.deepEqual(
    left.map((row) => row.name),
    ["b.docx"],
  );
  assert.deepEqual(
    run.read().map((read) => read.name),
    ["b.docx"],
  );
});

void test("an import keeps no more than its limit of files, and says which it turned away", async () => {
  const run = openCvImport();
  const many = Array.from({ length: CV_FILES_MAX + 2 }, (_, at) => file("cv.docx", `${at}.docx`));
  const shown = await run.add(many);
  assert.equal(shown.filter((row) => row.state === "read").length, CV_FILES_MAX);
  assert.equal(shown.filter((row) => row.state === "tooMany").length, 2);
  assert.equal(run.read().length, CV_FILES_MAX);
});

void test("a file past the size limit is turned away unread", async () => {
  const run = openCvImport();
  const head = new TextEncoder().encode("%PDF-1.7");
  const [row] = await run.addTooBig({ name: "huge.pdf", size: CV_FILE_BYTES_MAX + 1, head });
  assert.deepEqual(row && { kind: row.kind, state: row.state, size: row.size }, {
    kind: "pdf",
    state: "tooBig",
    size: CV_FILE_BYTES_MAX + 1,
  });
  assert.deepEqual(run.read(), []);
});

/** Six DOCX files, named from `from` on. */
const batch = (from: number) =>
  Array.from({ length: 6 }, (_, at) => file("cv.docx", `${from + at}.docx`));

void test("two adds at once still keep no more than the limit of files", async () => {
  const run = openCvImport();
  const [, both] = await Promise.all([run.add(batch(0)), run.add(batch(6))]);
  assert.equal(both.filter((row) => row.state === "read").length, CV_FILES_MAX);
  assert.equal(run.read().length, CV_FILES_MAX);
});

void test("a file that could not be read has no size, and one of a held name is turned away", () => {
  const run = openCvImport();
  const [unread] = run.addUnread("gone.pdf", null);
  assert.deepEqual(unread && { state: unread.state, size: unread.size }, {
    state: "unopened",
    size: null,
  });
  assert.equal(run.holds("gone.pdf"), true);
  assert.equal(run.addUnread("gone.pdf", 2048)[1]?.state, "added");
});

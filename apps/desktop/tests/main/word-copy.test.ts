// Which file of a CV goes to a form first (ARCHITECTURE §12.4).
import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { tmpdir } from "node:os";
import { cvDocx } from "@applycalm/resume-engine/docx";
import { parsePrintableCv } from "../../src/shared/cv-sheet.ts";
import { wordCopyIn } from "../../src/main/word-copy.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-word-copy-"));
after(() => rmSync(folder, { recursive: true, force: true }));

// Made-up data only (AGENTS.md, rule 8).
const printedIn = (language: string) =>
  parsePrintableCv({
    language,
    direction: "rtl",
    name: "رنا صالح",
    title: "مهندسة دعم",
    contact: ["rana@example.com"],
    summary: "تجيب عن أسئلة البستانيين.",
    skillsHeading: "المهارات",
    skills: ["SQL"],
    sections: [],
  });

/** An application's folder whose approval saved a CV in `language`, with `word` as its Word file. */
function approved(language: string, word?: Uint8Array | string): string {
  const at = mkdtempSync(join(folder, "application-"));
  const card = { language, name: "رنا صالح", headline: "", sections: [] };
  writeFileSync(join(at, "resume.json"), JSON.stringify({ printed: printedIn(language), card }));
  if (word !== undefined) writeFileSync(join(at, "resume.docx"), word);
  return at;
}

void test("the Word copy of the approved Arabic CV goes first", async () => {
  assert.equal(await wordCopyIn(approved("ar", cvDocx(printedIn("ar")))), "first");
});

void test("the PDF goes first when many sites read it well, or no Word copy is there", async () => {
  assert.equal(await wordCopyIn(approved("en", cvDocx(printedIn("en")))), "last");
  assert.equal(await wordCopyIn(approved("ar")), "none");
  assert.equal(await wordCopyIn(mkdtempSync(join(folder, "none-"))), "none");
});

void test("a Word file that is not the approved CV's goes to no form", async () => {
  const other = cvDocx({ ...printedIn("ar"), name: "شخص آخر" });
  assert.equal(await wordCopyIn(approved("ar", other)), "none");
  assert.equal(await wordCopyIn(approved("ar", "another program's file")), "none");
  const linked = approved("ar", cvDocx(printedIn("ar")));
  const file = join(linked, "resume.docx");
  renameSync(file, join(folder, "elsewhere.docx"));
  symlinkSync(join(folder, "elsewhere.docx"), file);
  assert.deepEqual(readFileSync(file), Buffer.from(cvDocx(printedIn("ar"))));
  assert.equal(await wordCopyIn(linked), "none");
});

void test("a saved record that cannot be read stops no fill, and its Word file goes to no form", async () => {
  const at = approved("ar", cvDocx(printedIn("ar")));
  writeFileSync(join(at, "resume.json"), '{"printed":{"language":"ar"');
  assert.equal(await wordCopyIn(at), "none");
  rmSync(join(at, "resume.json"));
  mkdirSync(join(at, "resume.json"));
  assert.equal(await wordCopyIn(at), "none");
});

void test("a folder, a link to one and a link to nothing in the Word file's place are no Word copy", async () => {
  const at = approved("ar");
  const file = join(at, "resume.docx");
  const other = join(folder, "a-folder");
  mkdirSync(other, { recursive: true });
  const places = [
    () => mkdirSync(file),
    () => symlinkSync(other, file, "junction"),
    () => symlinkSync(join(folder, "gone"), file, "junction"),
  ];
  for (const place of places) {
    place();
    assert.equal(await wordCopyIn(at), "none");
    rmSync(file, { recursive: true });
  }
});

void test("a Word file or a record the system refuses to read is no Word copy, and stops no fill", async () => {
  // Windows has no right that keeps a file from its own person.
  const refused = process.platform === "win32" ? "first" : "none";
  for (const name of ["resume.docx", "resume.json"]) {
    const at = approved("ar", cvDocx(printedIn("ar")));
    chmodSync(join(at, name), 0o000);
    assert.equal(await wordCopyIn(at), refused, name);
  }
});

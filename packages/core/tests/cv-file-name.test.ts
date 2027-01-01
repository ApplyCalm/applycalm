import assert from "node:assert/strict";
import { test } from "node:test";
import { cvFileName } from "../src/cv-file-name.ts";

const HIDDEN = String.fromCodePoint(0x202e);
const NARROW_SPACE = String.fromCodePoint(0x202f);

void test("a CV's file keeps the name the person gave it", () => {
  assert.equal(cvFileName("Rana Example CV.pdf", "pdf"), "Rana Example CV.pdf");
  assert.equal(cvFileName("سيرة رنا.docx", "docx"), "سيرة رنا.docx");
  assert.equal(cvFileName("Rana.v2.pdf", "pdf"), "Rana.v2.pdf");
});

void test("a name is one every system takes, with nothing hidden in it", () => {
  assert.equal(cvFileName("../../etc/Rana.pdf", "pdf"), "Rana.pdf");
  assert.equal(cvFileName("C:\\CVs\\Rana.pdf", "pdf"), "Rana.pdf");
  assert.equal(cvFileName('Rana: "maps"? <new>.pdf', "pdf"), "Rana maps new.pdf");
  assert.equal(cvFileName(`Rana${HIDDEN}fdp.pdf`, "pdf"), "Ranafdp.pdf");
  assert.equal(cvFileName(`Rana${NARROW_SPACE} CV\n.pdf`, "pdf"), "Rana CV.pdf");
  assert.equal(cvFileName("NUL.pdf", "pdf"), "CV.pdf");
  assert.equal(cvFileName("Con.Murphy.pdf", "pdf"), "CV.pdf");
  assert.equal(cvFileName("Connor.Murphy.pdf", "pdf"), "Connor.Murphy.pdf");
  assert.equal(cvFileName("...pdf", "pdf"), "CV.pdf");
  assert.equal(cvFileName("", "docx"), "CV.docx");
});

void test("Windows reserves device names with superscript digits", () => {
  assert.equal(cvFileName("COM¹.pdf", "pdf"), "CV.pdf");
  assert.equal(cvFileName("LPT².notes.pdf", "pdf"), "CV.pdf");
  assert.equal(cvFileName("com³.docx", "docx"), "CV.docx");
});

void test("removing punctuation leaves one space between words", () => {
  assert.equal(cvFileName("Rana : Maps.pdf", "pdf"), "Rana Maps.pdf");
});

void test("the end of a name says what the file is", () => {
  assert.equal(cvFileName("Rana.PDF", "pdf"), "Rana.pdf");
  assert.equal(cvFileName("Rana.doc", "docx"), "Rana.docx");
  assert.equal(cvFileName("Rana.pdf", "docx"), "Rana.docx");
  assert.equal(cvFileName("Rana 2.1", "pdf"), "Rana 2.1.pdf");
});

void test("a long name is cut between letters, and the two ways to write é give one name", () => {
  const long = cvFileName(`${"س".repeat(200)}.pdf`, "pdf");
  assert.equal(long, `${"س".repeat(90)}.pdf`);
  const apart = `Rene${String.fromCodePoint(0x301)}.pdf`;
  assert.equal(cvFileName(apart, "pdf"), `Ren${String.fromCodePoint(0xe9)}.pdf`);
  // A hidden mark between the two goes, and leaves one letter.
  const parted = `Rene${String.fromCodePoint(0x200d, 0x301)}.pdf`;
  assert.equal(cvFileName(parted, "pdf"), `Ren${String.fromCodePoint(0xe9)}.pdf`);
});

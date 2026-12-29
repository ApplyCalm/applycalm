import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cvFileShown,
  heldCvFile,
  isApprovedFile,
  isOwnCv,
  ownCvPath,
  toAttach,
} from "../src/approved-files.ts";

const OWN = ownCvPath("resume.pdf");

void test("a person's file named as ApplyCalm names its own is told apart, and shows by its name", () => {
  assert.equal(isOwnCv(OWN), true);
  assert.equal(isOwnCv("resume.pdf"), false);
  assert.equal(cvFileShown(OWN), "resume.pdf");
  assert.equal(cvFileShown("resume.pdf"), "resume.pdf");
});

void test("a form gets the person's own file first, and ApplyCalm's where it takes another type", () => {
  assert.deepEqual(toAttach(OWN, false), { cv: OWN, otherCvs: ["resume.pdf", "resume.docx"] });
  assert.deepEqual(toAttach(OWN, true), { cv: OWN, otherCvs: ["resume.docx", "resume.pdf"] });
});

void test("a Word copy beside ApplyCalm's PDF goes first, as it keeps the letters a PDF loses", () => {
  assert.deepEqual(toAttach("resume.pdf", true), { cv: "resume.docx", otherCvs: ["resume.pdf"] });
  assert.deepEqual(toAttach("resume.pdf", false), { cv: "resume.pdf" });
});

void test("an approval names ApplyCalm's files or the person's own in its folder, and nothing elsewhere", () => {
  for (const file of ["resume.pdf", "resume.docx", OWN, "original/سيرة رنا.docx"])
    assert.equal(isApprovedFile(file), true, file);
  for (const file of [
    "",
    "job.md",
    "../resume.pdf",
    "/etc/hosts",
    "original/",
    "original/.",
    "original/..",
    "original/../../../elsewhere.pdf",
    "original/..\\elsewhere.pdf",
    "original/C:elsewhere.pdf",
  ])
    assert.equal(isApprovedFile(file), false, file);
});

void test("the CV a form holds is the last of its files put there, and a letter is none", () => {
  assert.equal(heldCvFile([OWN, "letter.pdf"], OWN), OWN);
  assert.equal(heldCvFile([OWN, "resume.docx"], OWN), "resume.docx");
  assert.equal(heldCvFile(["resume.docx"], "resume.pdf"), "resume.docx");
  assert.equal(heldCvFile([OWN], "resume.pdf"), undefined);
  assert.equal(heldCvFile(["letter.pdf"], OWN), undefined);
});

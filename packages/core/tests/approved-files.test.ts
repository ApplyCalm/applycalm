import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cvFileShown,
  heldCvFile,
  isApprovedFile,
  isOwnCv,
  otherCvFiles,
  ownCvPath,
} from "../src/approved-files.ts";

const OWN = ownCvPath("resume.pdf");

void test("a person's file named as ApplyCalm names its own is told apart, and shows by its name", () => {
  assert.equal(isOwnCv(OWN), true);
  assert.equal(isOwnCv("resume.pdf"), false);
  assert.equal(cvFileShown(OWN), "resume.pdf");
  assert.equal(cvFileShown("resume.pdf"), "resume.pdf");
});

void test("only a person's own file has others in its place, ApplyCalm's PDF first", () => {
  assert.deepEqual(otherCvFiles(OWN), ["resume.pdf", "resume.docx"]);
  assert.deepEqual(otherCvFiles("resume.pdf"), []);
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
  assert.equal(heldCvFile(["resume.docx"], "resume.pdf"), undefined);
  assert.equal(heldCvFile(["letter.pdf"], OWN), undefined);
});

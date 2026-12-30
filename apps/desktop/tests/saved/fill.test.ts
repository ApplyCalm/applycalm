import assert from "node:assert/strict";
import { test } from "node:test";
import { againIn, fieldsIn, namesCvAnew, namesOfCv } from "./fill.ts";

const newly = (now: readonly string[], before: readonly string[] = []) =>
  namesCvAnew(namesOfCv(now), namesOfCv(before));

const button = (state: string) => `- button "Upload, such as cv.pdf"${state} [ref=e1]`;

void test("a line that names the CV counts once more than before, whatever its state", () => {
  assert.equal(newly([button(" [active]")], [button("")]), false);
  assert.equal(newly([button(""), "- text: cv.pdf"], [button("")]), true);
  assert.equal(newly(["- text: cv.pdf", "- text: cv.pdf"], ["- text: cv.pdf"]), true);
});

void test("a field that went is not the next one of its name", () => {
  const [work, home] = ['- textbox "Email" [ref=e1]', '- textbox "Email" [ref=e2]'];
  const [first] = fieldsIn([work, home].join("\n"));
  assert.ok(first !== undefined);
  assert.equal(againIn(home, first), undefined);
  assert.equal(againIn([home, work].join("\n"), first)?.ref, "e1");
  assert.equal(againIn('- textbox "Email" [ref=e8]', first)?.ref, "e8");
});

void test("words that say the file was not taken do not show it", () => {
  for (const failed of [
    "Unable to upload cv.pdf",
    "Upload failed for cv.pdf",
    "cv.pdf could not be uploaded",
    "cv.pdf is too large",
    "تعذّر رفع cv.pdf",
    "فشل رفع cv.pdf",
  ])
    assert.equal(newly([`- text: ${failed}`]), false, failed);
  assert.equal(newly(["- text: cv.pdf uploaded"]), true);
  assert.equal(newly(["- text: cv.pdf uploaded with no errors"]), true);
  assert.equal(newly(['- button "Remove cv.pdf" [ref=e1]']), true);
});

/** A read that shows cv.pdf in a list of files, with `says` beside it and an error of another field. */
const listed = (says: string) =>
  `
- text: Email could not be checked
- textbox "Email" [ref=e1]
- group "Resume" [ref=e2]:
  - button "Choose a file" [ref=e3]
  - list "Uploaded files" [ref=e4]:
    - listitem [ref=e5]:
      - generic [ref=e6]: cv.pdf
      - generic [ref=e7]: 0.1KB
      - ${says}
- group "Photo" [ref=e8]:
  - text: File upload failed`.split("\n");

void test("a page that names the CV and says beside it that the upload failed does not show it", () => {
  for (const failed of [
    'button "Delete cv.pdf, upload failed" [active] [ref=e9]: X',
    "generic [ref=e9]: File upload failed, please remove it and upload the file again.",
    'progressbar "Upload fehlgeschlagen" [ref=e9]',
    "generic [ref=e9]: فشل رفع الملف، احذفه ثم ارفعه من جديد",
    "generic [ref=e9]: تعذّر تحميل السيرة الذاتية",
  ])
    assert.equal(newly(listed(failed)), false, failed);
  for (const taken of [
    'button "Remove file" [ref=e9]',
    "generic [ref=e9]: A file cannot be larger than 5 MB",
    "generic [ref=e9]: Uploaded with no errors",
    "generic [ref=e9]: تم رفع الملف",
  ])
    assert.equal(newly(listed(taken)), true, taken);
});

/** A card that names the CV, with a failure under it and `more` beside both. */
const card = (more: string) => [
  "- generic [ref=e1]:",
  "  - generic [ref=e2]:",
  "    - paragraph [ref=e3]: cv.pdf",
  '    - button "Remove file" [ref=e4]',
  "  - paragraph [ref=e5]: Upload failed. Please try again.",
  ...(more === "" ? [] : [`  - ${more}`]),
];

void test("a failure counts against the CV as far out as the page shows no other field or file", () => {
  assert.equal(newly(card("")), false);
  assert.equal(newly(card('textbox "Portfolio" [ref=e6]')), true);
  assert.equal(newly(card("paragraph [ref=e6]: photo.png")), true);
  assert.equal(newly(["- text: cv.pdf - Erreur: -200, Message: HTTP Error."]), false);
});

// Which words of a link or a button say that it takes a file of this computer, in English and
// Arabic, so a hidden file field beside it may be the one it opens (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { alsoSends, fitsField, takesFile, wantsAPhoto } from "../../src/guard/files.ts";

void test("a control that says it takes a file is told by its words", () => {
  for (const name of [
    "Attach resume",
    "Upload Resume*",
    "Choose File*",
    "Browse...",
    "Browse files",
    "Browse for file",
    "رفع السجل الأكاديمي",
    "رفع شهادة التسجيل",
    "Drag and drop or browse",
    "Browse your computer",
    "Select a file",
    "Add your CV",
    "Drop your résumé here",
    "Upload profile image",
    "اختر الملف",
    "إرفاق السيرة الذاتية",
    "ارفع سيرتك",
    "تصفح",
    "أضف مرفقا",
    "تحميل السيرة الذاتية",
    "إرفاق خطاب التقديم",
    "إرفاق نموذج العمل",
    "Upload your CV to apply",
  ])
    assert.equal(takesFile(name), true, name);
});

void test("one that pastes, brings from another site or does something else is not", () => {
  for (const name of [
    "",
    "Paste resume",
    "Use My Indeed Resume",
    "Apply Using LinkedIn",
    "Upload from Dropbox",
    "Attach from Google Drive",
    "Remove file",
    "Choose a country",
    "Select",
    "Add another school",
    "Submit application",
    "لصق السيرة الذاتية",
    "حذف الملف",
    "اختر الدولة",
    "Upload CV and reset the form",
  ])
    assert.equal(takesFile(name), false, name);
});

void test("one that gives the person an empty form to fill in takes no file", () => {
  for (const name of ["تحميل نموذج السيرة", "تحميل القالب", "حمّل نموذج الطلب", "Download template"])
    assert.equal(takesFile(name), false, name);
});

void test("the Arabic word for upload, which is download too, needs a file of the person's", () => {
  for (const name of ["تحميل خطاب التقديم", "حمّل صورتك", "تحميل الملف", "حملي شهادتك"])
    assert.equal(takesFile(name), true, name);
  for (const name of [
    "تحميل",
    "تحميل الوصف الوظيفي",
    "تحميل ملف الوصف الوظيفي",
    "حمّل تفاصيل الوظيفة",
    "تحميل ملف إعلان الوظيفة",
    "تحميل ملف القالب",
  ])
    assert.equal(takesFile(name), false, name);
});

void test("what a button says it does besides taking a file is told from what the file is for", () => {
  for (const name of [
    "Upload CV and apply",
    "Upload, then submit",
    "Upload CV; submit application",
    "Upload CV / Submit application",
    "إرفاق السيرة؛ إرسال الطلب",
    "إرفاق السيرة وتقديم الطلب",
    "Send",
  ])
    assert.equal(alsoSends(name), true, name);
  for (const name of [
    "Upload your CV to apply",
    "To apply, upload your CV",
    "Upload a CV/letter to apply",
    "ارفع سيرتك الذاتية للتقديم",
    "Upload CV",
    "",
  ])
    assert.equal(alsoSends(name), false, name);
});

void test("one that also sends the application takes no file", () => {
  for (const name of [
    "Attach and submit",
    "Upload and apply",
    "Attach & send",
    "إرفاق وتقديم الطلب",
    "ارفع سيرتك وقدّم الآن",
    "إرفاق ثم إرسال",
  ])
    assert.equal(takesFile(name), false, name);
});

void test("a file field whose own words ask for another file is not what a control opens", () => {
  for (const [shown, own, accept] of [
    ["Upload resume", "profilePhoto", null],
    ["Attach CV", "candidate_photo", null],
    ["Upload resume", "uploadimage", null],
    ["Attach CV", "file-2", "image/*"],
    ["Upload resume", "", ".png, .JPG"],
    ["إرفاق السيرة الذاتية", "صورة شخصية", null],
    ["Upload your photo", "resumeFile", null],
    ["Upload your photo", "cvfile", null],
    ["Upload your photo", "myCV2", null],
    ["Attach CV", "img_1", null],
  ] as const)
    assert.equal(fitsField(shown, { own, accept }), false, `${shown} / ${own} / ${accept}`);
});

void test("one whose own words ask for the same file, or for none, may be", () => {
  for (const [shown, own, accept] of [
    ["Upload resume", "resume_file", ".pdf, image/*"],
    ["Attach CV", "applicantCv", null],
    ["Attach CV", "file-input", "application/pdf"],
    ["Attach CV", "file-input", ".png, .pdf"],
    ["Choose file", "profilePhoto", "image/*"],
    ["Resume* Choose file", "upload", ""],
    ["Upload resume or photo", "photo", "image/*"],
    ["إرفاق السيرة الذاتية", "resume", null],
    // A short word inside another one says nothing: "recv", a name and a career.
    ["Upload your photo", "recv", null],
    ["Upload resume", "منصور", null],
    ["Upload your photo", "المسيرة المهنية", null],
    // No page names a field with a word this long, so it takes no time to read.
    ["Upload your photo", `cv${"1".repeat(200)}`, null],
  ] as const)
    assert.equal(fitsField(shown, { own, accept }), true, `${shown} / ${own} / ${accept}`);
});

const wants = (said: readonly string[], accept: string | null = null, path = "/apply/cv.pdf") =>
  wantsAPhoto(accept, said, path);

void test("a file asked for as a photo is no CV, by the button, the field or its types", () => {
  assert.equal(wants(["Upload CV"], "image/*"), true);
  assert.equal(wants(["Upload file"], ".jpg, .png,"), true);
  for (const said of [
    "Upload photo",
    "ارفع صورتك",
    "profilePhoto",
    "bewerbungsfoto",
    "Foto",
    "証明写真",
    "Фотография",
    "صورة شخصية",
  ])
    assert.equal(wants(["Upload CV", said]), true, said);
  for (const said of ["", "resume", "cv photo upload", "attachment", "Ausbildung"])
    assert.equal(wants(["Lebenslauf hochladen", said]), false, said);
  assert.equal(wants(["resume"], ".pdf,image/*"), false);
  assert.equal(wants(["photo"], "image/*", "/apply/me.JPG"), false);
});

const fits = (shown: string, own: string) => fitsField(shown, { own, accept: null });

void test("a button for a CV in another language opens no field for a letter", () => {
  for (const shown of [
    "Lebenslauf hochladen",
    "Subir currículum",
    "上传简历",
    "Загрузить резюме",
  ]) {
    assert.equal(fits(shown, "coverLetter"), false, shown);
    assert.equal(fits(shown, "certificate"), false, shown);
    assert.equal(fits(shown, "resume_file"), true, shown);
    assert.equal(fits(shown, "attachment1"), true, shown);
  }
  assert.equal(fits("Anschreiben hochladen", "cover_letter"), true);
  assert.equal(fits("Anschreiben hochladen", "cv"), false);
});

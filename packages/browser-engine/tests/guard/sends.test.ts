import assert from "node:assert/strict";
import { test } from "node:test";
import { namesSending } from "../../src/guard/sends.ts";

void test("a name that sends an application or moves it on is one, in English and Arabic", () => {
  for (const name of [
    "Submit",
    "SUBMIT APPLICATION",
    "Quick apply",
    "Apply now",
    "→ Send",
    "Next",
    "Next step",
    "Continue to review",
    "Save & continue",
    "Review and submit",
    "إرسال",
    "الإرسال",
    "تقديم الطلب",
    "قدّم الآن",
    "التالي",
    "حفظ ومتابعة",
  ])
    assert.equal(namesSending(name), true, name);
});

void test("an answer is none, though it holds such a word", () => {
  for (const name of [
    "",
    "Yes",
    "No",
    "Next week",
    "Does not apply",
    "I applied before",
    "Finished school",
    "Completed",
    "نعم",
    "لا",
    "الأسبوع التالي",
    "لا ينطبق",
  ])
    assert.equal(namesSending(name), false, name);
});

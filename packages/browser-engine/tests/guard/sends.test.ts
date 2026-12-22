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
    "Click here to submit",
    "Continue and submit",
    "Continue your application and submit",
    "Complete and send",
    "Check your answers and send",
    "Save",
    "Confirm",
    "Done",
    "Register now",
    "Complete application",
    "حفظ",
  ])
    assert.equal(namesSending(name, "button"), true, name);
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
    "Complete",
    "Agree",
    "I do not apply",
  ])
    assert.equal(namesSending(name, "button"), false, name);
});

void test("a box may agree to messages or to sending, and is not named Submit itself", () => {
  for (const role of ["checkbox", "radio", "switch"]) {
    for (const name of ["Submit application", "Apply", "Save and continue", "إرسال"])
      assert.equal(namesSending(name, role), true, `${role} ${name}`);
    for (const name of [
      "Send me news",
      "أرسل لي الأخبار",
      "I agree that you may send me messages",
      "I have read the notice and submit my data",
    ])
      assert.equal(namesSending(name, role), false, `${role} ${name}`);
  }
});

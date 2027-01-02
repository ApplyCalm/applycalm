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
    "Complete your application",
    "Confirm application",
    "Save my application",
    "Finish the form",
    "Yes, continue",
    "I agree and continue",
    "Go to next step",
    "تأكيد الطلب",
    "أكمل طلبك",
    "الخطوة التالية",
    "الصفحة التالية",
    "التسجيل",
    "سجّل الآن",
    "إنهاء طلب التوظيف",
    "حفظ الطلب",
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
    "ليس لدي سجل",
    "لا ينطبق",
    "Complete",
    "Agree",
    "I do not apply",
    "Doesn't apply",
    "Doesn’t apply",
    "I will finish school next year",
    "Confirmed by my employer",
    "Save the date",
    "Agree with the application of the rule",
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

void test("a name that sends is one with a Latin i in its Cyrillic word too", () => {
  for (const name of ["Надiслати", "Надiслати заявку", "Вiдправити", "Далi"])
    assert.equal(namesSending(name, "button"), true, name);
  assert.equal(namesSending("Надiслати заявку", "checkbox"), true);
  for (const name of ["Ваше мiсто", "Чернiгiв", "Надiя"])
    assert.equal(namesSending(name, "button"), false, name);
});

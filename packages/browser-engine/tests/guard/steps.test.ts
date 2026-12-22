import assert from "node:assert/strict";
import { test } from "node:test";
import { namesStep } from "../../src/guard/steps.ts";

void test("a button that goes to the next step or adds a part of the form is a step", () => {
  for (const name of [
    "Next",
    "NEXT →",
    "Next step",
    "Next: Work history",
    "Go to next page",
    "Continue",
    "Continue to questions",
    "Continue application",
    "Save and continue",
    "Save & Next",
    "Proceed to the next step",
    "Add another",
    "+ Add",
    "Add education",
    "Add another job",
    "Save and add another",
  ])
    assert.equal(namesStep(name), true, name);
});

void test("a button that may send, sign in, agree, attach or do something else is none", () => {
  for (const name of [
    "",
    "Submit",
    "Apply",
    "Apply now",
    "Send",
    "Finish",
    "Done",
    "Save",
    "Confirm",
    "Complete application",
    "Next and submit",
    "Continue to submit",
    "Continue and finish",
    "Review and submit",
    "Continue with Google",
    "Continue with LinkedIn",
    "Continue with email",
    "Continue to sign in",
    "Continue to log in",
    "Continue as Mira",
    "Continue without saving",
    "Agree and continue",
    "Accept and continue",
    "Confirm and continue",
    "Pay and continue",
    "Add file",
    "Add a photo",
    "Add attachment",
    "Add CV",
    "Add resume",
    "Add photos",
    "Add videos",
    "Add resumes",
    "Add cards",
    "Continue by submitting",
    "Add to favourites",
    "Add card",
    "Back",
    "Previous",
    "Remove",
    "Delete",
    "Cancel",
    "Yes",
    "Discontinue",
    "Do not continue",
  ])
    assert.equal(namesStep(name), false, name);
});

void test("the Arabic names are read as the English ones are", () => {
  for (const name of [
    "التالي",
    "الخطوة التالية",
    "الصفحة التالية",
    "متابعة",
    "حفظ ومتابعة",
    "إضافة",
    "أضف وظيفة أخرى",
    "اذهب إلى الصفحة التالية",
    "الانتقال إلى الخطوة التالية",
    "المتابعة للخطوة التالية",
    "متابعة إلى الأسئلة",
  ])
    assert.equal(namesStep(name), true, name);
  for (const name of [
    "إرسال",
    "تقديم",
    "إنهاء",
    "موافقة ومتابعة",
    "المتابعة باستخدام جوجل",
    "متابعة وإرسال",
    "متابعة مع جوجل",
    "المتابعة بحساب جوجل",
    "المتابعة عبر لينكد إن",
    "متابعة للتقديم",
    "المتابعة لتقديم الطلب",
    "المتابعة للدفع",
    "المتابعة لتسجيل الدخول",
    "متابعة للدخول",
    "متابعة بالبريد الإلكتروني",
    "متابعة بالإيميل",
    "المتابعة عن طريق غوغل",
    "إضافة فيديو",
    "إضافة بطاقتك",
    "إضافة سيرتك الذاتية",
    "أضف للمفضلة",
    "إضافة مرفقات",
    "إضافة مستندات",
    "إضافة الملفات",
    "إضافة ملف",
    "أضف إلى المفضلة",
    "رجوع",
  ])
    assert.equal(namesStep(name), false, name);
});

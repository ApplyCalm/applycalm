// What a page says after the person's press sent a form (outcome.ts): whether it tells that an
// application arrived, in English and Arabic. A false "applied" is worse than a missed one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { givesThanks, type PageSaid, outcomeOf, pressSends } from "../src/outcome.ts";

const FORM: PageSaid = {
  text: "Apply for Baker\nFull name\nEmail\nSubmit application",
  fields: ["name", "email"],
  password: false,
  file: true,
  invalid: false,
  buttons: ["Submit application"],
  pressed: "Submit application",
};
const page = (text: string, more: Partial<PageSaid> = {}): PageSaid => ({
  text,
  fields: [],
  password: false,
  file: false,
  invalid: false,
  buttons: [],
  ...more,
});
const after = (text: string, more: Partial<PageSaid> = {}) => outcomeOf(FORM, page(text, more));

void test("a page that says the application arrived, with the form gone, is applied", () => {
  for (const text of [
    "Thank you for applying to Orchard Lane.",
    "Thanks for applying, Mira!",
    "Thank you so much for your application",
    "Application submitted!",
    "Application received",
    "Your application has been submitted",
    "Success\nYour application was successfully submitted. We'll contact you if there are next steps.",
    "We've received your application and will review it. We are unable to reply to everyone.",
    "Orchard Lane has received your application.",
    "You have successfully applied for this job",
    "شكرًا لتقديمك على الوظيفة",
    "شكرا على تقديم طلبك",
    "تم استلام طلبك بنجاح",
    "تم إرسال طلبك",
    "لقد استلمنا طلبك وسنراجعه قريبًا",
    "تم التقديم بنجاح",
  ])
    assert.equal(after(text), "applied", text);
});

void test("words that say it did not arrive, or only may, are unclear", () => {
  for (const text of [
    "Thank you",
    "Success!",
    "Thank you for subscribing to our newsletter",
    "Your message has been sent",
    "Your application has been saved",
    "Your application has not been submitted yet",
    "Your application could not be submitted",
    "You have already applied for this job",
    "Once your application has been submitted, we will email you.",
    "After we have received your application, a recruiter calls you.",
    "Your application is submitted when you press Submit",
    "Application received by 5 May gets an answer first",
    "Our steps: application received, interview, offer",
    "Thank you for your application. Something went wrong, please try again.",
    "Your email address has been received",
    "سيتم إرسال طلبك بعد المراجعة",
    "لم يتم إرسال طلبك",
    "بعد أن تم استلام طلبك نتصل بك",
    "تم حفظ طلبك",
    "تم استلام طلبك. حدث خطأ، حاول مرة أخرى",
  ])
    assert.equal(after(text), "unclear", text);
});

void test("words that deny it, or ask whether it arrived, are unclear however they are written", () => {
  for (const text of [
    "You haven't submitted your application yet.",
    "You haven’t submitted your application yet.",
    "You havenʼt submitted your application",
    "You havent submitted your application",
    "Sorry, we haven't received your application.",
    "We hadn’t received your application",
    "We can't say we received your application",
    "Nobody received your application",
    "Nobody at Orchard Lane has received your application",
    "None of us received your application",
    "We are unable to say we received your application",
    "We failed after we received your application",
    "Your application has been submitted to nobody",
    "Your application was received? Not yet",
    "Has the team received your application?",
    "Have you submitted your application",
    "Make sure your application has been submitted",
    "Check your application was received",
    "Anyone who sent your application can see it",
    "Thank you for applying. Unfortunately your application wasn't submitted",
    "Thank you for applying. We haven't received your application",
    "Thank you for applying. We were unable to submit it",
    "Thank you for applying. The upload failed",
    "ما استلمنا طلبك",
    "لم يتم استلام طلبك",
    "لن يكون قد تم استلام طلبك",
    "لا نعرف إن تم استلام طلبك",
    "ليس صحيحًا أنه تم استلام طلبك",
    "غير مؤكد أنه تم استلام طلبك",
    "تعذر القول إنه تم استلام طلبك",
    "شكرًا لتقديمك. ما وصلنا طلبك بعد",
    "هل تم استلام طلبك؟",
  ])
    assert.equal(after(text), "unclear", text);
});

void test("a greeting, a name or a plain start before the words changes nothing", () => {
  for (const text of [
    "Congratulations Mira, your application has been submitted",
    "This is to confirm that we have received your application.",
    "Hi Mira, we've received your application",
    "The hiring team at Orchard Lane has received your application",
    "Thank you for your interest in Orchard Lane, we have received your application",
    "Your application has been received and no further action is needed",
    "تهانينا! لقد استلمنا طلبك",
    "مرحبا، تم استلام طلبك",
  ])
    assert.equal(after(text), "applied", text);
});

void test("the usual ways an Arabic page says that the application arrived are applied", () => {
  for (const text of [
    "يسرّنا أن نؤكد أننا استلمنا طلبك.",
    "يسرنا إعلامك بأننا استلمنا طلبك",
    "يسعدنا إبلاغك بأنه تم استلام طلبك بنجاح",
    "نود أن نعلمك أننا تلقينا طلبك",
    "نؤكد لكم أننا استلمنا طلبكم",
    "نؤكد استلام طلبك، وسنراجعه قريبًا",
    "يسرنا أن نؤكد لكم استلامنا لطلبكم",
    "هذه الرسالة لتأكيد استلام طلبك",
    "نشكرك على تقديم طلبك",
    "نود أن نشكركم على تقدمكم للوظيفة",
    "شكرًا للتقدم للوظيفة",
    "شكرًا على التقدم بطلب توظيف",
    "شكرًا لك على التقدم بطلب",
    "نشكرك على تقدمك للعمل معنا",
    "تم التقدم للوظيفة بنجاح",
    "شكرًا جزيلًا لك على تقديم طلبك",
    "شكرًا لاهتمامك بالعمل معنا، لقد استلمنا طلبك",
    "لقد تلقينا طلب التوظيف الخاص بك",
    "وصل طلبك إلينا",
    "تم استلام الطلب",
    "تم التقديم على الوظيفة بنجاح",
    "لقد تقدمت للوظيفة بنجاح",
    "مرحبًا أحمد، لقد استلمنا طلبك",
    "عزيزي المتقدم، تم استلام طلبك",
    "أهلًا بك، تم استلام طلبك",
  ])
    assert.equal(after(text), "applied", text);
});

void test("the same Arabic words with a denial, a condition or another application are unclear", () => {
  for (const text of [
    "يسرنا أن نؤكد أننا لم نستلم طلبك",
    "لا يمكننا أن نؤكد أننا استلمنا طلبك",
    "سنؤكد لك أننا استلمنا طلبك",
    "سيسرنا أن نؤكد استلام طلبك",
    "نؤكد استلام طلبك خلال يومين",
    "نؤكد استلام طلبك عند وصوله",
    "نود إعلامك متى تم استلام طلبك",
    "يسرنا أن نراك بعد أن استلمنا طلبك",
    "نشكرك على تقديم طلبك بعد التسجيل",
    "مرحبًا، إذا استلمنا طلبك نتصل بك",
    "مرحبًا أحمد، بعد أن استلمنا طلبك نتصل بك",
    "مرحبًا إذا أكملت النموذج، استلمنا طلبك",
    "عزيزي المتقدم، لم نستلم طلبك",
    "يرجى التأكد من أنه تم استلام طلبك",
    "وصل طلبك إلى المرحلة الثانية",
    "لقد استلمنا طلبك السابق",
    "شكرًا لتقديمك طلبك الأول",
    "هل يسرنا أن نؤكد أننا استلمنا طلبك؟",
  ])
    assert.equal(after(text), "unclear", text);
});

void test("Arabic words of thanks for going forward, not for an application, are unclear", () => {
  for (const text of [
    "شكرا للتقدم إلى الخطوة التالية",
    "شكرًا على التقدم في عملية التسجيل",
    "شكرًا لتقدمك إلى الخطوة التالية",
    "نشكركم على تقدمكم في التسجيل",
    "شكرًا للتقدم",
    "شكرًا للتقدم بطلب التسجيل",
    "تم التقدم بنجاح",
  ])
    assert.equal(after(text), "unclear", text);
});

void test("a step of a form that goes on is unclear, in Arabic digits and words too", () => {
  const thanks = "شكرًا لتقديمك";
  for (const text of [
    `${thanks}\nالخطوة ٢ من ٣`,
    `${thanks}\nالخطوة ۲ من ۳`,
    `${thanks}\nالخطوة الثانية من ثلاث`,
    `${thanks}\n٢ من ٣`,
    "تم استلام طلبك في ٢٠٢٣",
    "Thank you for applying\nStep two of three",
    "Thank you for applying\nStep 2/3",
    "Thank you for applying\nPage 2 of 3",
  ])
    assert.equal(after(text), "unclear", text);
  for (const name of [
    "Continue",
    "Next",
    "Save and continue",
    "متابعة",
    "التالي",
    "التالية",
    "الخطوة التالية",
    "الصفحة التالية",
    "القسم التالي",
    "حفظ والانتقال إلى الخطوة التالية",
  ])
    assert.equal(after(thanks, { buttons: [name] }), "unclear", name);
  for (const name of ["Continue browsing jobs", "Close", "الوظيفة التالية"])
    assert.equal(after(thanks, { buttons: [name] }), "applied", name);
});

void test("a press that saves, leaves or only moves on sent no application", () => {
  const said = page("Your application has been submitted");
  for (const pressed of [
    "Save and exit",
    "Save",
    "Save and finish later",
    "Submit later",
    "Save and continue",
    "Continue",
    "Next",
    "Cancel",
    "حفظ وخروج",
    "حفظ",
    "",
  ])
    assert.equal(outcomeOf({ ...FORM, pressed }, said), "unclear", pressed);
  for (const pressed of [
    "Submit",
    "Apply now",
    "Finish",
    "Review and submit",
    "إرسال الطلب",
    "تقديم",
  ])
    assert.equal(outcomeOf({ ...FORM, pressed }, said), "applied", pressed);
});

void test("a list of the person's applications tells of no one of them", () => {
  for (const text of [
    "My applications\nNurse\nApplication submitted",
    "Your applications (3)\nBaker\nApplication received",
    "طلباتي\nممرض\nتم استلام طلبك",
  ])
    assert.equal(after(text), "unclear", text);
  assert.equal(after("Application submitted\nView my applications"), "applied");
});

void test("words about another application, a draft or a closed job are unclear", () => {
  for (const text of [
    "Your application was submitted previously",
    "Your application has been submitted for another role",
    "Your application was sent back to you",
    "Your application was received in 2023",
    "We received your application to Baker on 3 May. Continue to Field engineer",
    "Draft saved. Your application has been sent to your email",
    "Withdraw\nYour application has been submitted",
    "Your application has been submitted incorrectly",
    "This job is no longer open. Thank you for your application",
    "Sorry, this posting closed. Thanks for applying",
    "تم إرسال طلبك سابقًا",
    "تم استلام طلبك كمسودة",
    "تم إرسال طلبك إلى وظيفة أخرى",
  ])
    assert.equal(after(text), "unclear", text);
});

void test("a page that thanks the person and still asks something of them is unclear", () => {
  for (const text of [
    "Thank you for your application so far. Step 2 of 4",
    "Confirm your email to finish. Your application has been received but is not complete",
    "Verify your email so that your application is sent",
    "You're almost done! Thank you for applying. Please answer a few more questions",
    "To complete your application, verify your email. Thank you for applying",
    "Enter the code we sent to finish. Your application has been received",
    "Your session expired. Thank you for applying",
    "Your application could not be processed. Your application has been submitted",
    "شكرًا لتقديمك. يرجى تأكيد بريدك الإلكتروني",
    "شكرًا لتقديمك. طلبك غير مكتمل",
    "شكرًا لتقديمك\nالخطوة 2 من 4",
    "شكرًا لتقديمك. انتهت الجلسة",
  ])
    assert.equal(after(text), "unclear", text);
});

void test("the same words prove nothing while a form still waits, or when they were there before", () => {
  const thanks = "Thank you for applying";
  assert.equal(after(thanks, { fields: ["email"] }), "unclear");
  assert.equal(after(thanks, { fields: ["school", "degree", "year"] }), "unclear");
  assert.equal(after(thanks, { file: true }), "unclear");
  assert.equal(after(thanks, { invalid: true }), "unclear");
  assert.equal(after(thanks, { buttons: ["Submit answers"] }), "unclear");
  assert.equal(after(thanks, { buttons: ["إرسال الطلب"] }), "unclear");
  assert.equal(outcomeOf({ ...FORM, text: `${FORM.text}\n${thanks}` }, page(thanks)), "unclear");
  // A box for news and jobs like it on the page of thanks.
  assert.equal(after(thanks, { fields: ["news"], buttons: ["Apply", "Subscribe"] }), "applied");
});

void test("a page that asked for a password signed the person in, so it proves nothing", () => {
  const signIn = { ...FORM, password: true };
  assert.equal(outcomeOf(signIn, page("Application submitted")), "unclear");
});

void test("one box alone, as a search or a sign-in by email has, sends no application", () => {
  const one = { ...FORM, file: false, fields: ["email"] };
  assert.equal(outcomeOf(one, page("Your application was submitted")), "unclear");
});

void test("a last page that shows what was filled sends it by its own button", () => {
  const review = { ...FORM, file: false, fields: [] };
  assert.equal(outcomeOf(review, page("Application submitted")), "applied");
  const turned = { ...review, pressed: "Show more" };
  assert.equal(outcomeOf(turned, page("Application submitted")), "unclear");
});

void test("a list of the steps of hiring says nothing of this application", () => {
  assert.equal(after("How we hire\nApplication received\nInterview\nOffer"), "unclear");
});

void test("a button that sends or moves on is told from others", () => {
  for (const name of ["Submit application", "Apply now", "Next", "إرسال الطلب"])
    assert.equal(pressSends({ ...FORM, pressed: name }), true, name);
  for (const pressed of ["Add file", "Yes", ""])
    assert.equal(pressSends({ ...FORM, pressed }), false, pressed);
});

void test("a button that only moves on is never applied, though its page may give thanks", () => {
  const step = { ...FORM, pressed: "Continue" };
  const thanks = page("Your application has been submitted");
  assert.equal(outcomeOf(step, thanks), "unclear");
  assert.equal(givesThanks(step, thanks), true);
  const keepsButton = page("Your application has been submitted", { buttons: ["Continue"] });
  assert.equal(outcomeOf(FORM, keepsButton), "unclear");
  assert.equal(givesThanks(step, keepsButton), true, "the words are enough");
  assert.equal(givesThanks(step, page("Your answers were saved.")), false);
  assert.equal(givesThanks(step, page("Your application was not submitted.")), false);
});

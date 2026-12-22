// What a page says after the person's press sent a form (outcome.ts): whether it tells that an
// application arrived, in English and Arabic. A false "applied" is worse than a missed one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type PageSaid, outcomeOf, pressSends } from "../src/outcome.ts";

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

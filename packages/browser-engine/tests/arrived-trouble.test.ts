// What a page says of trouble, of a sending that goes on and of the steps left, beside its thanks
// (../src/arrived.ts, ../src/arrived-in.ts). A false "applied" is worse than a missed one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { after } from "./arrived-after.ts";
import { MAY_COME, receiptIn, SENDS_STILL, TROUBLE, YES } from "./arrived-trouble.ts";

/** Checks what a page with a receipt tells once it says each of `texts` too. */
function reads(told: "applied" | "unclear", receipt: string, texts: readonly string[]): void {
  assert.equal(after(receipt), "applied", receipt);
  const others = texts.filter((text) => after(`${receipt}\n${text}`) !== told);
  assert.deepEqual(others, [], `read as another answer than ${told}`);
}

void test("trouble with the sending denies the thanks before it", () => {
  reads("unclear", YES.en, [
    "We have sent you an email about a problem with your application.",
    "If you are seeing this message there was a problem submitting your application.",
    "We are sorry to report a problem with your application.",
    "If you see this message, submission cancelled.",
    "Report this code to IT, and your submission was interrupted.",
    "Please contact support about this problem as your submission timed out.",
    "We were sending your application when a problem occurred.",
    "Problem submitting application.",
    "There are problems on our end.",
    "There are 2 issues you need to fix.",
    "Submission timed out, would you like to retry?",
    "There was a problem submitting your application.",
    "There was an issue with your submission.",
    "There has been a problem.",
    "There are problems with your application.",
    "We had trouble processing your application.",
    "We're having trouble submitting your application.",
    "We are having trouble processing your application.",
    "We ran into a problem while sending your form.",
    "We are experiencing technical difficulties.",
    "We encountered an unexpected technical problem.",
    "We've encountered a problem.",
    "You should know there was a problem submitting your application.",
    "A problem occurred.",
    "Problem submitting your application",
    "Something is wrong with your submission.",
    "Application submission timed out.",
    "There was no response and your submission timed out.",
    "Submission timeout.",
    "The request timed out.",
    "Your submission was interrupted.",
    "Submission cancelled.",
    "We lost the connection while sending your form.",
  ]);
  reads("unclear", YES.ar, [
    "حدث خلل أثناء إرسال طلبك.",
    "نواجه مشكلة تقنية حاليا.",
    "لا توجد مشكلة في بياناتك ولكن حدثت مشكلة في إرسال طلبك.",
    "خطأ في الإرسال، هل تريد إعادة المحاولة؟",
    "حدثت مشكلة أثناء إرسال طلبك.",
    "هناك مشكلة في طلبك.",
    "واجهنا مشكلة في إرسال الطلب.",
    "نعتذر عن مشكلة في إرسال طلبك.",
    "أبلغ الخادم عن خطأ أثناء إرسال الطلب.",
    "إذا رأيت هذه الرسالة فهناك مشكلة في طلبك.",
    "لو سمحت هناك مشكلة في طلبك.",
  ]);
});

void test("trouble that may come, or that a page helps with, denies nothing", () => {
  reads("applied", YES.en, [
    "For questions or issues with your application, contact us.",
    "Contact us with questions or problems with your application.",
    "Contact us to report a problem with your application.",
    "Unless there is a problem with your application, we will write next week.",
    "When there is a problem with your application, we will write to you.",
    "Was there a problem with your application, or do you have questions?",
    "If you had a problem submitting your application, tell us.",
    "If there was an issue with your submission, we will write to you.",
    "If a problem occurred, tell us.",
    "If you have any questions, concerns, or issues with your application, contact us.",
    "In case of any problem with your application, write to us.",
    "Should there be a problem with your application, we will call.",
    "We will tell you if there is a problem with your application.",
    "Having trouble with your application? Contact us.",
    "Issues with your application? Email careers@example.com.",
    "Problems with your application? Contact us.",
    "For problems with your application, email careers@example.com.",
    "For issues with your application, contact us.",
    "Contact us about any problems with your application.",
    "Contact support for help with problems with your application.",
    "There was no problem with your application.",
    "Report a problem",
    "Report a problem with your application",
    "You like problem solving.",
    "There are big problems we solve together.",
    "Follow open issues on our site.",
  ]);
  reads("applied", YES.ar, [
    "إن واجهتك مشكلة في طلبك، تواصل معنا.",
    "إذا كانت هناك مشكلة في طلبك فسنخبرك.",
    "إذا كنت تواجه مشكلة في طلبك فأخبرنا.",
    "إذا واجهت مشكلة أثناء إرسال طلبك فأخبرنا.",
    "إذا حصلت مشكلة في طلبك أخبرنا.",
    "في حال واجهت مشكلة، تواصل معنا.",
    "في حال واجهتك مشكلة في طلبك أخبرنا.",
    "في حال وجود أي مشكلة في طلبك أخبرنا.",
    "لأي سؤال أو مشكلة تواصل معنا.",
    "للإبلاغ عن مشكلة تواصل معنا.",
    "لا توجد مشكلة في طلبك.",
    "نحل مشاكل كبيرة معا.",
  ]);
});

void test("a sending that goes on still is no receipt", () => {
  reads("unclear", YES.en, [
    "Please wait until your application is submitted.",
    "Please wait until your application has been submitted.",
    "Please wait until we have finished submitting your application.",
    "Please wait for your application to be submitted.",
    "Please wait while your application is submitted.",
    "Please wait while we process your application.",
    "Processing your application…",
    "Please do not refresh or close this page.",
    "Submission pending.",
    "Your submission is pending.",
    "Your submission is still in progress.",
    "Your application is being submitted.",
    "Your application is being sent.",
    "Your application is being sent now.",
    "Your application is being sent, do not close this page.",
    "Your application is being sent. Please wait.",
    "Your application is being sent to the employer, please wait.",
    "Your application is being sent to the employer now.",
    "Your application is pending submission.",
    "Your application is waiting to be submitted.",
    "Your application is queued for submission.",
    "We are still sending your application.",
    "We're submitting your application. Please wait.",
    "We are sending your application now.",
    "Please wait, we are submitting your application.",
    "Please wait while we submit your application.",
    "Submitting your application",
    "Submitting application…",
    "Sending application…",
    "Please wait while we finish submitting your application.",
    "Finalizing your submission. Please do not close this window.",
    "Finalizing your submission",
    "Please do not close this window.",
    "Do not close this page until your application is submitted.",
  ]);
  reads("unclear", YES.ar, [
    "جاري إرسال طلبك الرجاء الانتظار.",
    "جارٍ إرسال طلب التوظيف.",
    "جاري إرسال طلبك.",
    "جاري الإرسال.",
    "طلبك قيد الإرسال.",
    "يتم إرسال طلبك الآن.",
    "يتم الآن إرسال طلبك.",
  ]);
  reads("applied", YES.ar, ["طلبك قيد المراجعة.", "جاري إرسال رسالة تأكيد إلى بريدك."]);
});

void test("a review, a mail or a tip after the sending denies nothing", () => {
  reads("applied", YES.en, [
    "Please wait until your application has been reviewed.",
    "Please wait for your confirmation email to be sent.",
    "A copy of your application is being sent to your inbox now.",
    "Submission processing may take two weeks.",
    "Sender: recruiting@example.com",
    "Your application is pending review.",
    "Status: pending review",
    "Your submission is pending review by our team.",
    "Your application is being reviewed.",
    "Your application is being sent to the team.",
    "We are sending your application to the hiring team.",
    "We are sending your confirmation email shortly.",
    "A confirmation email is being sent.",
    "Submitting your application is the first step.",
    "You can close this window now.",
    "Sending application tips to your inbox",
    "Submitting your application does not guarantee an interview.",
  ]);
});

void test("trouble denies the thanks in every language of the tables", () => {
  for (const [language, texts] of Object.entries(TROUBLE))
    reads("unclear", receiptIn(language), texts);
});

void test("trouble that may come denies nothing in any of them", () => {
  for (const [language, texts] of Object.entries(MAY_COME))
    reads("applied", receiptIn(language), texts);
});

void test("a sending that goes on denies the thanks in each, and one of a mail does not", () => {
  for (const [language, { still, mail }] of Object.entries(SENDS_STILL)) {
    reads("unclear", receiptIn(language), still);
    reads("applied", receiptIn(language), mail);
  }
});

void test("a step counts with the name of the step after it", () => {
  reads("unclear", YES.en, [
    "Phase 2 of 3 — Verification",
    "İlerleme: 2/3 — Doğrulama",
    "Progression : 2 sur 3 — Vérification",
    "Progression : 2 sur 3 – Vérification de vos données",
    "Fortschritt: 2 von 3 (Prüfung der Angaben)",
    "Fortschritt 2/3 | Prüfung",
    "Fortschritt 2/3 — Form 1a2",
    "Progress: 2 of 3 — Verification",
    "Progress: 2 of 3 - Check your answers",
    "2 of 3 steps — Verification",
    "2 of 3 — Verification",
  ]);
  reads("unclear", YES.ar, ["التقدم: 2 من 3 — المراجعة", "التقدم: ٢ من ٣ — المراجعة"]);
  reads("applied", YES.en, [
    "Results: 1 of 12 — Remote jobs",
    "Rating: 5 of 5 (Excellent)",
    "Glassdoor: 4 of 5 — Great Place to Work",
    "1 of 12 jobs",
    "Page views: 24/7 – every day",
    "Reference: 12af34 - Berlin",
    "Reference: 12/34 - Berlin",
    "Submitted: 05/12 – Berlin",
    "Applied 4/12 — Senior Engineer",
    "Glassdoor: 4/5 — Great Place to Work",
    "Showing 1 of 12 — Remote jobs",
  ]);
});

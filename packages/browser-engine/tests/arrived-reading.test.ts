// How src/arrived-in.ts reads a sentence of a page: a greeting before it, and the steps, commas and
// spans of days that folding its letters would lose.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type PageSaid, outcomeOf } from "../src/outcome.ts";

const page = (text: string): PageSaid => ({
  text,
  fields: [],
  password: false,
  file: false,
  invalid: false,
  buttons: [],
});
const FORM: PageSaid = {
  ...page("Obstgasse"),
  fields: ["a", "b", "c"],
  file: true,
  buttons: ["Submit application"],
  pressed: "Submit application",
};
const after = (text: string) => outcomeOf(FORM, page(text));

void test("a greeting may name the person", () => {
  for (const text of [
    "Hallo Rana, deine Bewerbung ist eingegangen.",
    "Sehr geehrte Frau Rana El Haddad, wir haben Ihre Bewerbung erhalten.",
    "Beste Jan van Dijk, uw sollicitatie is ontvangen.",
    "Bonjour, votre candidature a été envoyée.",
    "Hola Rana: tu solicitud ha sido enviada.",
    "Здравствуйте, Рана, ваша заявка отправлена.",
    "שלום רנה, המועמדות שלך התקבלה.",
    "سلام رعنا، درخواست شما ثبت شد.",
    "您好，您的申请已提交成功。",
    "尊敬的李安，您的申请已提交成功。",
  ])
    assert.equal(after(text), "applied", text);
});

void test("a condition after a greeting, or an earlier application, tells nothing", () => {
  for (const text of [
    "Bonjour, si votre candidature a été envoyée",
    "Bonjour si votre candidature a été envoyée",
    "Hola, si tu solicitud fue enviada",
    "Hallo, als je sollicitatie is ontvangen",
    "Hallo Rana, wenn deine Bewerbung eingegangen ist",
    "Hallo, deine frühere Bewerbung ist eingegangen",
    "Здравствуйте, если ваша заявка отправлена",
    "שלום אם המועמדות שלך התקבלה",
    "שלום אם סיימת, המועמדות שלך התקבלה",
    "سلام اگر درخواست شما ثبت شد",
    "سلام وقتی ثبت کردید، درخواست شما ثبت شد",
    "नमस्ते अगर आपका आवेदन प्राप्त हो गया है",
    "您好，如果您的申请已提交成功",
    "您好如果填完，您的申请已提交成功",
    "สวัสดี ถ้าใบสมัครของคุณส่งเรียบร้อยแล้ว",
  ])
    assert.equal(after(text), "unclear", text);
});

void test("a step of a form is one in every way of writing it", () => {
  for (const [receipt, step] of [
    ["지원서가 접수되었습니다.", "진행 상태 2/3"],
    ["지원서가 접수되었습니다.", "지금 보고 계신 화면의 진행 상태 2/3"],
    ["您的申请已提交成功。", "进度 2／3"],
    ["ส่งใบสมัครเรียบร้อยแล้ว", "ความคืบหน้า 2/3"],
    ["Ihre Bewerbung ist eingegangen.", "Fortschritt 2/3"],
    ["Votre candidature a été envoyée.", "Progression : 2 sur 3"],
    ["درخواست شما ثبت شد.", "2 از 3"],
  ]) {
    assert.equal(after(receipt ?? ""), "applied", receipt);
    assert.equal(after(`${receipt}\n${step}`), "unclear", step);
  }
});

void test("a span of days or hours is no step, and asking not to send twice is no denial", () => {
  for (const [receipt, more] of [
    ["Ihre Bewerbung ist eingegangen.", "Antwortzeit: 2–3 Tage"],
    ["Votre candidature a été envoyée.", "3 à 5 jours"],
    ["Tu solicitud ha sido enviada.", "Lunes 9 a 18"],
    ["Uw sollicitatie is ontvangen.", "Bereikbaar 24/7"],
    ["您的申请已提交成功。", "请不要重复提交。"],
    ["您的申请已提交成功。", "请勿重复提交。"],
    // Each part before a comma is read by itself, as the denial of one is not that of the next.
    ["您的申请已提交成功。", "不久，我们会查看您提交的资料。"],
    ["Thank you for applying.", "Showing 1 of 12 jobs"],
  ])
    assert.equal(after(`${receipt}\n${more}`), "applied", more);
});

void test("words after a greeting that say when or with what are no name", () => {
  for (const text of [
    "您好，收到确认邮件后，您的申请已提交成功。",
    "您好收到确认邮件后，您的申请已提交成功。",
    "您好，收到確認郵件時，您的申请已提交成功。",
    "שלום עם קבלת המייל, המועמדות שלך התקבלה.",
    "שלום, עם קבלת המייל, המועמדות שלך התקבלה.",
    "سلام با دریافت ایمیل، درخواست شما ثبت شد.",
    "سلام، با دریافت ایمیل، درخواست شما ثبت شد.",
    "محترم ای میل ملنے پر، آپ کی درخواست موصول ہو گئی ہے",
    "नमस्ते ईमेल मिलने पर, आपका आवेदन प्राप्त हो गया है।",
    "প্রিয় ইমেইল পেলে, আপনার আবেদন জমা হয়েছে।",
    "สวัสดี เมื่อได้รับอีเมล, ส่งใบสมัครเรียบร้อยแล้ว",
    "مرحبا مع استلام الرسالة، تم استلام طلبك",
  ])
    assert.equal(after(text), "unclear", text);
});

void test("a date is no step, however a page writes it", () => {
  const dates = [
    "1/5/2027",
    "2027/1/5",
    "2026/9/5",
    "1.5/2027",
    "2027-1/5",
    "1/5.2027",
    "1/5-2027",
  ];
  for (const receipt of [
    "Thank you for applying.",
    "Ihre Bewerbung ist eingegangen.",
    "지원서가 접수되었습니다.",
    "您的申请已提交成功。",
    "ส่งใบสมัครเรียบร้อยแล้ว",
    "ご応募ありがとうございます。応募が完了しました。",
  ])
    for (const date of dates)
      for (const line of [date, `Obstgasse ${date}`])
        assert.equal(after(`${receipt}\n${line}`), "applied", `${receipt} ${line}`);
  for (const step of ["진행 상태 2/3", "进度 2/3", "ความคืบหน้า 2/3"])
    assert.equal(after(`Thank you for applying.\n${step}`), "unclear", step);
});

void test("only a request not to do it is no denial, in the words of a language that can say both", () => {
  const applied = "応募が完了しました。";
  for (const [receipt, text] of [
    [applied, "応募を送信できないようです。"],
    [applied, "応募を送信できないようになっています。"],
    [applied, "応募が送信されないでしょう。"],
    ["Votre candidature a été envoyée.", "Nous ne pouvons pas confirmer la réception."],
    ["Tu solicitud ha sido enviada.", "No podemos confirmar la recepción."],
    ["Sua candidatura foi enviada.", "Não podemos confirmar o recebimento."],
    ["La tua candidatura è stata inviata.", "Non possiamo confermare la ricezione."],
    ["Candidatura ta a fost trimisă.", "Nu putem confirma primirea."],
    ["המועמדות שלך התקבלה.", "איננו יכולים לאשר את קבלת הטופס."],
  ]) {
    assert.equal(after(receipt ?? ""), "applied", receipt);
    assert.equal(after(`${receipt}\n${text}`), "unclear", text);
  }
  for (const text of [
    "二重に応募しないようにお願いします。",
    "二重に応募しないようご注意ください。",
    "再び応募しないでください。",
  ])
    assert.equal(after(`${applied}\n${text}`), "applied", text);
});

void test("an English word that another language shares denies nothing in English", () => {
  const thanks = "Thank you for applying.";
  for (const text of [
    "Contract",
    "Job type: Contract",
    "If you received this in error, contact us",
    "The date of expiration of this offer is 1 May",
  ])
    assert.equal(after(`${thanks}\n${text}`), "applied", text);
  for (const text of [
    "Se ha producido un error",
    "Terjadi error saat mengirim lamaran",
    "Error",
    "Server error",
    "Error 500, please contact us",
    "Error while sending your application",
    "There was some error with your form",
    "Your email address is invalid",
    "Bewerbung fehlgeschlagen",
    "Je sollicitatie is nog een concept",
  ])
    assert.equal(after(`${thanks}\n${text}`), "unclear", text);
});

void test("a question tells nothing, whatever mark ends it", () => {
  for (const mark of ["?", "؟", "？", "﹖"]) {
    assert.equal(after(`Your application was received${mark}`), "unclear", mark);
    assert.equal(after(`تم استلام طلبك${mark}`), "unclear", mark);
    // What it asks about may stand after it, in quotation marks.
    for (const quoted of ["“Your application was received”", "«تم استلام طلبك»"])
      assert.equal(after(`Did you see this message${mark} ${quoted}`), "unclear", quoted);
    assert.equal(after(`Haben Sie das gelesen${mark} „Ihre Bewerbung ist eingegangen“`), "unclear");
  }
  for (const text of [
    "Did you see this message﹖ ＂Your application was received＂",
    "Did you see this message? “Thank you for applying. Your application was received.”",
    "Såg du detta? ”Din ansökan har skickats”",
    "Så du dette? »Din ansøgning er modtaget«",
    "Avez-vous lu ceci ? « Votre candidature a été envoyée »",
    "Did you see this message?\r\n“Your application was received”",
    "Did you see this message? \n“Your application was received”",
    "Did you see this message: “Your application was received”",
    "Did you see this message? “Thank you! Your application was received.”",
    "“Your application was received.”?",
    "Haben Sie das gelesen? \n„Ihre Bewerbung ist eingegangen“",
    "Είδατε αυτό; «Η αίτησή σας υποβλήθηκε»",
  ])
    assert.equal(after(text), "unclear", text);
  assert.equal(after("Any questions? Your application was received."), "applied");
  assert.equal(after("“Any questions?” Your application was received."), "applied");
  assert.equal(after("Read it? “We hire. We grow.” Your application was received."), "applied");
});

void test("a step counted in another language goes on after thanks in English or Arabic", () => {
  for (const receipt of ["Thank you for applying.", "تم استلام طلبك."]) {
    assert.equal(after(receipt), "applied", receipt);
    for (const step of [
      "Progression : 2 sur 3",
      "Fortschritt: 2 von 3",
      "2 از 3",
      "Progression : 3/10",
      "Fortschritt 2/10",
      "Fortschritt 2von3",
      "Trin 2af3",
    ])
      assert.equal(after(`${receipt}\n${step}`), "unclear", `${receipt} ${step}`);
    // A reference may hold the letters of a word that counts, as "af" and "de" are.
    for (const other of ["Reference: 12af34", "ID: 12de34", "1z2", "24/7"])
      assert.equal(after(`${receipt}\n${other}`), "applied", `${receipt} ${other}`);
  }
});

void test("an error the page names by its kind denies the thanks before it", () => {
  for (const text of [
    "There was a server error.",
    "There was an unexpected error.",
    "Internal server error on this page.",
    "A technical error stopped us.",
    "Unexpected error on our server.",
    "There was an in-app error.",
    "There was a sign-in error.",
    "Submission error for your form.",
    "Your submission ended in error.",
    "There was a plug-in error.",
  ])
    assert.equal(after(`Thank you for applying. ${text}`), "unclear", text);
  for (const text of [
    "هناك خطأ في الخادم.",
    "وقع خطأ تقني.",
    "خطأ داخلي في الخادم.",
    "خطأ غير متوقع",
    "خطأ",
    "خطأ الخادم.",
    "خطأ 500.",
    "خطأ إرسال النموذج.",
    "توجد أخطاء في النموذج.",
    "لو سمحت، هناك خطأ في بياناتك.",
    "لو سمحت هناك خطأ في بياناتك.",
    "إذا رأيت هذه الرسالة، وقع خطأ.",
    "إذا رأيت هذه الرسالة وقع خطأ تقني.",
  ])
    assert.equal(after(`تم استلام طلبك. ${text}`), "unclear", text);
  for (const [receipt, text] of [
    ["Thank you for applying.", "If you got the email in error, tell us."],
    ["Thank you for applying.", "If you got the email by error, tell us."],
    ["Thank you for applying.", "If you see a spelling error, tell us."],
    ["Thank you for applying.", "If you believe this is in error, tell us."],
    ["Thank you for applying.", "If this message was sent to you in error, tell us."],
    ["Thank you for applying.", "Your form was sent without error."],
    ["تم استلام طلبك.", "إذا وصلتك هذه الرسالة بالخطأ فتجاهلها."],
    ["تم استلام طلبك.", "إذا كان هناك خطأ في بياناتك فأخبرنا."],
    ["تم استلام طلبك.", "في حال وجود أي خطأ في بياناتك أخبرنا."],
    ["تم استلام طلبك.", "أرسل النموذج دون أي خطأ."],
    ["تم استلام طلبك.", "إذا لاحظت أي خطأ في بياناتك فأخبرنا."],
  ])
    assert.equal(after(`${receipt} ${text}`), "applied", text);
});

void test("the full stop of Urdu ends a sentence", () => {
  const receipt = "آپ کی درخواست موصول ہو گئی ہے۔";
  assert.equal(after(`${receipt} شکریہ`), "applied");
  assert.equal(after(`${receipt} شکریہ۔`), "applied");
  for (const denial of ["خرابی ہوئی۔", "آخری مرحلہ ابھی باقی ہے۔", "دو مراحل باقی ہیں"])
    assert.equal(after(`${receipt} ${denial}`), "unclear", denial);
});

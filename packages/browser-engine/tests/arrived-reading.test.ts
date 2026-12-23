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

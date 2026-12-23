import assert from "node:assert/strict";
import { test } from "node:test";
import { type AskedWords, isEnglish, isRead, needsMeaning } from "../../src/guard/meaning.ts";

/** Whether the agent has to say what a text field of these words asks, with no word of its own. */
const asksFor = (field: AskedWords): boolean =>
  needsMeaning({ role: "textbox", ...field }, undefined);

void test("a question in English or Arabic needs no word of the agent's", () => {
  for (const name of [
    "First name",
    "Résumé/CV *",
    "Why Fernbrook?",
    "Why do you want to work at Orchard Lane?",
    "Which countries are you authorised to work in?",
    "What are your salary expectations (EUR)?",
    "Studies completed",
    "الاسم الأول",
    "المُسمّى الوظيفي",
    "متى يمكنك البدء؟",
  ])
    assert.equal(asksFor({ name }), false, name);
});

void test("a question in a language the guard has no words of needs the agent to say what it asks", () => {
  for (const name of [
    "Jina la kwanza", // Swahili, first name
    "Namba ya kitambulisho cha taifa", // Swahili, national ID number
    "Nafn", // Icelandic, name
    "Kennitala", // Icelandic, national ID number
    "የትውልድ ቀን", // Amharic, date of birth
    "შვილის სახელი", // Georgian, child's name
    "Ծննդյան ամսաթիվ", // Armenian, date of birth
    "பெயர்", // Tamil, name
    "ناوی یەکەم", // Kurdish, first name
    "N.I.D.A.", // Tanzania's identity authority
  ])
    assert.equal(asksFor({ name }), true, name);
});

void test("a question in a language with a table needs it too, since a table may lack a word", () => {
  for (const name of ["Vorname", "Prénom", "Apellido", "氏名", "שם פרטי", "पहला नाम", "Adınız"])
    assert.equal(asksFor({ name }), true, name);
});

void test("one word of another language in a short English question is not read", () => {
  assert.equal(asksFor({ name: "Kitambulisho number" }), true);
  assert.equal(asksFor({ name: "Number (kitambulisho)" }), true);
  assert.equal(asksFor({ name: "Kennitala of the person who applies here" }), true);
});

void test("a name that says nothing of the question leaves it to the words around the field", () => {
  const swahili = "Namba ya kitambulisho";
  for (const name of ["", "*", "Your answer", "Enter text", "Number", "12", "إجابتك"]) {
    assert.equal(asksFor({ name, beside: swahili }), true, `beside ${name}`);
    assert.equal(asksFor({ name, placeholder: swahili }), true, `placeholder of ${name}`);
    assert.equal(asksFor({ name, groups: [swahili] }), true, `group of ${name}`);
    assert.equal(asksFor({ name, beside: "City" }), false, name);
  }
});

void test("words beside a named text field are read, and beside a named list may be its answer", () => {
  const beside = "Namba ya kitambulisho";
  assert.equal(asksFor({ name: "First name", beside }), true);
  assert.equal(asksFor({ name: "University", role: "combobox", beside }), false);
});

void test("a choice is read by the question around it, and by its own words with none", () => {
  const box = { role: "checkbox", name: "Ndiyo" };
  assert.equal(needsMeaning({ ...box, groups: ["Do you have a visa?"] }, undefined), false);
  assert.equal(needsMeaning({ ...box, groups: ["Una visa?"] }, undefined), true);
  assert.equal(needsMeaning({ ...box, beside: "Una visa?" }, undefined), true);
  assert.equal(needsMeaning(box, undefined), true);
  assert.equal(needsMeaning({ role: "checkbox", name: "English (ENG)" }, undefined), false);
});

void test("a field with no words around it is read by those the page wrote for it", () => {
  assert.equal(asksFor({ name: "", written: ["Namba ya kitambulisho"] }), true);
  assert.equal(asksFor({ name: "", written: ["City"] }), false);
  assert.equal(asksFor({ name: "", written: "unread" }), false);
});

void test("a field that shows no words at all needs none", () => {
  assert.equal(asksFor({ name: "" }), false);
  assert.equal(asksFor({ name: "Date" }), false);
});

void test("plain English says what a field asks, and the page's own words do not", () => {
  const name = "Jina la kwanza";
  const needs = (means: string) => needsMeaning({ role: "textbox", name }, means);
  assert.equal(needs("first name"), false);
  assert.equal(needs("The date the person can start"), false);
  assert.equal(needs(name), true);
  assert.equal(needs(""), true);
  assert.equal(needs("?"), true);
  assert.equal(needs("الاسم الأول"), true);
});

void test("English is read by its words' endings, and a longer question may hold an odd word", () => {
  assert.equal(isEnglish("Countries studied, planned moves and running agreements"), true);
  assert.equal(isEnglish("Have you used Kubernetes?"), true);
  assert.equal(isEnglish("Kubernetes"), false);
  assert.equal(isEnglish("Used Kubernetes daily"), false);
  assert.equal(isRead(""), false);
});

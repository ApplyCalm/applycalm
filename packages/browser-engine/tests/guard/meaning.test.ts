import assert from "node:assert/strict";
import { test } from "node:test";
import { isEnglish, isRead } from "../../src/guard/english.ts";
import { type AskedWords, needsMeaning } from "../../src/guard/meaning.ts";
import { fewestMs, shown, speedTest, within } from "./speed.ts";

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
    "I hold a diving licence",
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

void test("one word of another language keeps an English question unread, however long it is", () => {
  for (const name of [
    "What is your kennitala?", // Icelandic, national ID number
    "What is your Kennitala?",
    "Please enter your kitambulisho", // Swahili, identity card
    "Tell us about your kitambulisho and where you got it",
    "Questions about Your Kennitala",
    "Please give us your CPF so that we can prepare your contract", // Brazil's tax number
    "Do you hold a NIDA at the moment?", // Tanzania's identity number
    "Your data za kuzaliwa",
  ])
    assert.equal(asksFor({ name }), true, name);
});

void test("an employer's name is read over only where English puts one", () => {
  for (const name of [
    "Have you worked at Fernbrook before?",
    "How did you hear about Fernbrook?",
    "What makes you want to join Fernbrook Lane?",
    "May we keep your personal data for two years?",
  ])
    assert.equal(asksFor({ name }), false, name);
  assert.equal(asksFor({ name: "Are you a client of Fernbrook?" }), true);
});

void test("a hint or a heading in another language counts beside an English name", () => {
  const swahili = "Namba ya kitambulisho";
  for (const role of ["textbox", "combobox"]) {
    assert.equal(asksFor({ role, name: "Reference", placeholder: swahili }), true, role);
    assert.equal(asksFor({ role, name: "Reference", groups: [swahili] }), true, role);
    assert.equal(asksFor({ role, name: "Reference", groups: [swahili, "Details"] }), true, role);
    assert.equal(asksFor({ role, name: "Reference", placeholder: "Your answer" }), false, role);
  }
  const groups = [swahili, "Do you have one?"];
  assert.equal(needsMeaning({ role: "radio", name: "Yes", groups }, undefined), true);
  assert.equal(asksFor({ name: "", beside: "City", placeholder: swahili }), true);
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

void test("a part of an answer or a word of how to answer is told from a question in any language", () => {
  const parts = ["Monat", "Año", "JJ/MM/AAAA", "Gün", "年", "일", "Nummer", "Nº"];
  for (const name of [...parts, "Auswählen", "Bitte wählen", "必須"]) {
    assert.equal(asksFor({ name, beside: "City" }), false, name);
    assert.equal(asksFor({ name, beside: "Namba ya kitambulisho" }), true, name);
  }
  for (const name of ["Vorname", "¿Cuándo puede empezar?", "志望動機"])
    assert.equal(asksFor({ name, beside: "City" }), true, name);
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

/** Whether a field in Icelandic, which has no list, is still asked about once `means` is given. */
const needsBeyond = (means: string) => needsMeaning({ role: "textbox", name: "Kennitala" }, means);

void test("a meaning that says nothing of what is asked is asked for again", () => {
  for (const means of [
    "value",
    "the value",
    "answer",
    "field",
    "text field",
    "your information",
    "some details",
    "personal data",
    "personal details of the applicant",
    "number",
    "a number",
    "code",
    "the ID",
    "document number",
    "official number",
    "what the form asks",
    "the text to enter here",
    "something about the person",
    "date",
    "day",
    "unknown",
    "not sure",
    "yes",
  ])
    assert.equal(needsBeyond(means), true, means);
  for (const means of [
    "first name",
    "name",
    "town",
    "start date",
    "number of children",
    "phone number",
    "the country they live in",
    "reason for leaving",
  ])
    assert.equal(needsBeyond(means), false, means);
});

/** Whether the choice `name` in `group` needs its meaning. */
const choiceNeeds = (name: string, group: string, role = "checkbox") =>
  needsMeaning({ role, name, groups: [group] }, undefined);

void test("a choice that asks a question of its own is read for its language, whatever group it is in", () => {
  for (const name of [
    "Avez-vous une carte vitale ?",
    "Acceptez-vous de travailler le samedi et le dimanche",
    "Je confirme que mes informations sont exactes",
    "Nakubali masharti?",
    "同意しますか？",
    "この応募に関する個人情報の取り扱いに同意します",
  ])
    for (const group of ["Additional questions", "Do you agree?", "Your skills"])
      assert.equal(choiceNeeds(name, group), true, `${group}: ${name}`);
  for (const group of ["Additional questions", "Personal information", "Consent", "Section 2"])
    assert.equal(choiceNeeds("Nakubali", group), true, group);
  // An answer to the group's own question needs none, in whatever words.
  for (const name of ["Ndiyo", "Deutsch", "Kubernetes", "São Paulo"])
    for (const role of ["checkbox", "radio"])
      assert.equal(choiceNeeds(name, "Which of these do you know?", role), false, name);
  assert.equal(choiceNeeds("I have used Kubernetes in my last job", "Your skills"), false);
  assert.equal(choiceNeeds("Do you agree to the terms?", "Additional questions"), false);
});

void test("a field with no words around it is read by those the page wrote for it", () => {
  assert.equal(asksFor({ name: "", written: ["Namba ya kitambulisho"] }), true);
  assert.equal(asksFor({ name: "", written: ["City"] }), false);
  assert.equal(asksFor({ name: "", written: "unread" }), false);
});

void test("a joiner inside a word tells Persian's and Urdu's letters from Arabic's", () => {
  assert.equal(asksFor({ name: "رشته تحصیلی" }), true);
  assert.equal(asksFor({ name: "سال\u200Cها" }), true);
  assert.equal(asksFor({ name: "المدينة" }), false);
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

void test("English is read by its words' endings, and every word has to be known", () => {
  assert.equal(isEnglish("Countries studied, planned moves and running agreements"), true);
  assert.equal(isEnglish("Have you used Kubernetes?"), false);
  assert.equal(isEnglish("Kubernetes"), false);
  assert.equal(isEnglish("Used Kubernetes daily"), false);
  assert.equal(isRead(""), false);
  // Polish and Italian write "data" for a date, so two words with it are no plain English yet.
  assert.equal(isRead("Start data"), false);
  assert.equal(isRead("Work with data"), true);
});

/** Whether the agent has to say what a list beside "About you" asks that holds `words`. */
const asksInside = (words: string): boolean =>
  needsMeaning({ name: "", role: "combobox", beside: "About you", inside: [words] }, undefined);

void test("the words inside a list with no name ask too, also beside words it can read", () => {
  assert.equal(asksInside("Fæðingarár"), true); // Icelandic, year of birth
  assert.equal(asksInside("Choose"), false);
});

/** The CPU milliseconds it takes to read a field that says `name` wherever a field has words. */
const readMs = (name: string) => {
  const field = { name, role: "textbox", placeholder: name, beside: name, groups: [name] };
  return fewestMs(() => needsMeaning(field, name), shown(name));
};

speedTest("a field's words are read in time that grows with their length alone", 80, () => {
  for (const part of [
    "\t",
    " ",
    "why Orchard ",
    "at A",
    "n.i.d.",
    "(EN",
    "dd/",
    "क्",
    "日",
    "a(",
    ".",
  ])
    for (const start of ["", "Card number "]) {
      const [short, long] = [2_000, 8_000].map((size) => start + part.repeat(size / part.length));
      within(readMs(`${long}!`), 4 * readMs(`${short}!`), 20, shown(long));
    }
});

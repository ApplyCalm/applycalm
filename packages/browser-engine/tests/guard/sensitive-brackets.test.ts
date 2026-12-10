// The names of the fields only the person fills, from the council's ninth to eleventh rounds: any
// marks between a card and its name, a bracket left open in a group's name, an empty bracket, an
// Arabic count, an Arabic licence and a held Arabic question that asks a name (README,
// ARCHITECTURE §4.4). Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FieldWords, isSensitive } from "../../src/guard/sensitive.ts";

const named = (name: string, more: Partial<FieldWords> = {}): FieldWords => ({ name, ...more });
const list = { role: "combobox", tag: "select" };

/** The names of the fields of `fields` the guard leaves to the agent. */
const agents = (fields: readonly FieldWords[]) =>
  fields.filter((field) => !isSensitive(field)).map((field) => field.name);

void test("a card's name after any marks, a group whose bracket is left open read both ways, an empty bracket, an Arabic count of a document's digits, an account's adjective and a held Arabic question that asks a name are the person's", () => {
  assert.deepEqual(
    agents([
      named("Name", { groups: ["Card details *"] }),
      named("Name", { groups: ["Card/details"] }),
      named("Name:", { groups: ["Payment_method_(Card_details)"] }),
      named("* Name", { groups: ["Card"] }),
      named("Card* Name"),
      named("Card -- Name"),
      named("Card | Name"),
      named("Name", { groups: ["Billing (Card (Visa) *"] }),
      named("Number", { groups: ["Section (Payment method (Card details)"] }),
      named("Expiry", { groups: ["(Billing (Card (Visa))"] }),
      named("Date", { groups: ["Section (Personal (birth details)"] }),
      named("Number", { groups: ["(Payment (Account (primary))"] }),
      named("Number", { groups: ["Section (Card (16 digits)"] }),
      named("الرقم", { groups: ["بيانات (البنك"] }),
      named("Number", { groups: ["(Bank (optional) details"] }),
      named("Expiry", { groups: ["(Billing (Card (Visa)"] }),
      named("Number", { groups: ["Billing (info (Card ())"] }),
      named("Valid thru", { groups: ["Card"] }),
      named("رقم", { placeholder: "الإقامة ()" }),
      named("رقم", { placeholder: "جواز السفر متعدد الاستخدام" }),
      named("رقم", { placeholder: "جواز السفر (عدد 9 خانات)" }),
      named("جواز السفر (عدد 9 خانات)", { placeholder: "رقم" }),
      named("حسابك بنكي"),
      named("هل لديك حساب بنكي، اسم حسابك؟", list),
      named("هل لديك بطاقة دفع، اسم بطاقتك؟", list),
      named("هل لديك حساب بنكي، اسم فرعك؟", list),
    ]),
    [],
  );
});

void test("a licence's number followed by any words but work's, an asylum seeker's ID, a residence card's or permit's number, a number sign after marks under A/C, a card's name beside an underscore, a count of a document's own digits or letters and nested empty brackets are the person's", () => {
  assert.deepEqual(
    agents([
      named("الرقم على الرخصة: مطلوب"),
      named("الرقم على الرخصة - مطلوب"),
      named("الرقم على الرخصة السارية"),
      named("الرقم على الرخصة الخاصة بك"),
      named("الرقم على الرخصة أو جواز السفر"),
      named("الرقم على رخصتك السارية"),
      named("الرقم على الرخصة الدولية"),
      named("رقم على الرخصة الدولية للقيادة"),
      named("الرقم على رخصة المرور"),
      named("الرقم على رخصة الإقامة"),
      named("الرقم المطبوع على رخصة إقامتك"),
      named("الرقم المدون على رخصتك الصادرة من المرور"),
      named("الرقم على هوية طالب اللجوء"),
      named("الرقم على بطاقة الإقامة"),
      named("الرقم على تصريح الإقامة"),
      named("رقم رخصة الإقامة"),
      named("- #", { groups: ["A/C"] }),
      named(": #", { groups: ["Payment (A/C)"] }),
      named(":#", { groups: ["A/C details"] }),
      named("_ #", { groups: ["A/C"] }),
      named("— #", { groups: ["A/C"] }),
      named("Account", { groups: ["A/C"], placeholder: ": #" }),
      named("billing_card_name"),
      named("card_name_1"),
      named("Card Name__"),
      named("Name", { groups: ["Payment_method_Card_details"] }),
      named("Name_", { groups: ["Card"] }),
      named("رقم", { placeholder: "الهوية (عدد 14 خانة)" }),
      named("رقم", { placeholder: "هويتك (عدد 14 رقم)" }),
      named("رقم", { placeholder: "جواز السفر (عدد 9 أحرف)" }),
      named("رقم", { placeholder: "جواز السفر (عدد 8-9 خانات)" }),
      named("رقم", { placeholder: "جواز السفر (عدد تسع خانات)" }),
      named("رقم", { placeholder: "جواز السفر (عدد الأحرف 9)" }),
      named("رقم", { placeholder: "جواز السفر (عدد الرموز 9)" }),
      named("Number", { placeholder: "Passport, number of letters: 9" }),
      named("رقم", { placeholder: "الإقامة (())" }),
      named("رقم", { placeholder: "الإقامة (( ))" }),
    ]),
    [],
  );
});

void test("a report card's name, an employee's or a library's card with an empty bracket, a number on an employee's ID or a work licence, a count of countries and a held Arabic question stay the agent's", () => {
  const theirs = [
    named("Report card name"),
    named("Number", { groups: ["Employee card ()"] }),
    named("Number", { groups: ["Library card ()"] }),
    named("الرقم على هوية الموظف"),
    named("الرقم على رخصة العمل"),
    named("الرقم على رخصة مزاولة المهنة"),
    named("الرقم على رخصة التمريض"),
    named("الرقم على الرخصة المهنية"),
    named("employee_card_name"),
    named("رقم", { placeholder: "عدد الدول التي يسمح جواز سفرك بدخولها" }),
    named("رقم", { placeholder: "العدد الإجمالي للدول التي يسمح جواز سفرك بدخولها" }),
    named("هل لديك حساب بنكي؟", list),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
  );
});

void test("an Arabic count of a document's own digits with a pronoun, an article or a number after it, a card's name beside another script, a female asylum seeker's ID and a hint's mark after an unseen one are the person's", () => {
  assert.deepEqual(
    agents([
      named("رقم", { placeholder: "جواز السفر (عدد خاناته 9)" }),
      named("رقم", { placeholder: "الهوية (عدد أرقامها 10)" }),
      named("رقم", { placeholder: "الهوية (عدد 14 رقمًا)" }),
      named("Number", { placeholder: "جواز السفر (عدد أرقامه 9)" }),
      named("جواز السفر (عدد خاناته 9)", { placeholder: "رقم" }),
      named("الرقم", { placeholder: "جواز السفر - عدد خاناته 9" }),
      named("رقم", { placeholder: "جواز السفر (عدد حروفه 9)" }),
      named("رقم", { placeholder: "بطاقة الإقامة (عدد خاناتها 10)" }),
      named("رقم", { placeholder: "جواز السفر (العدد الإجمالي للخانات: 9)" }),
      named("رقم", { placeholder: "جواز السفر (العدد: 9)" }),
      named("رقم", { placeholder: "الهوية (العدد 14)" }),
      named("رقم", { placeholder: "جواز السفر (بعدد 9)" }),
      named("رقم", { placeholder: "جواز السفر (بالعدد 9)" }),
      named("رقم", { placeholder: "جواز السفر، العدد 9" }),
      named("رقم", { placeholder: "جواز السفر بعدد تسعة" }),
      named("رقم", { placeholder: "جواز السفر (العدد الرتبي)" }),
      named("رقم", { placeholder: "جواز السفر (العدد المكون من 9 خانات)" }),
      named("رقم", { placeholder: "جواز السفر (بعدد 8 إلى 9 خانات)" }),
      named("رقم", { placeholder: "جواز السفر (وعدد خاناته 9)" }),
      named("رقم", { groups: ["الدفع (بيانات (()) البطاقة)"] }),
      named("Card nameمطلوب", { role: "textbox", tag: "input" }),
      named("بطاقةCard Name"),
      named("Card Name必填"),
      named("Card: Nameمطلوب"),
      named("éCard* Name"),
      named("Card: Name٣"),
      named("الرقم على هوية طالبة اللجوء"),
      named("الرقم على هوية طالبة لجوء"),
      named("الرقم على هوية طالبي اللجوء"),
      named("Document", {
        tag: "textarea",
        placeholder: "Passport number\u200B\u0301. Do not include spaces",
      }),
      named("بطاقة ا\u064A\u064E\u064F\u0650\u0651\u0654تمان"),
      named("رقم رخصة سا\u064A\u0651\u0651\u0651\u0651\u0654ق"),
      named("إجابة س\u0648\u064E\u064F\u0650\u0651\u0654ال الأمان"),
    ]),
    [],
  );
});

void test("a mark after an unseen character joins no letter, but a hamza still joins its letter, in a name, a placeholder or a text area's hint", () => {
  const hint = (placeholder: string) => named("Document", { tag: "textarea", placeholder });
  assert.deepEqual(
    agents([
      named("Passport number\u200B\u0301"),
      named("Document", { placeholder: "Passport number\u200B\u0301" }),
      hint("Passport number\u200B\u0301. Do not include spaces"),
      named("بطاقة ا\u064A\u200B\u0654تمان"),
      hint("بطاقة ا\u064A\u0654تمان. Do not include spaces"),
      hint("بطاقة ا\u064A\u200B\u0654تمان. Do not include spaces"),
    ]),
    [],
  );
});

/** The fewest milliseconds of three the guard takes to read `field`. */
function timeOf(field: FieldWords): number {
  return Math.min(
    ...[1, 2, 3].map(() => {
      const started = performance.now();
      isSensitive(field);
      return performance.now() - started;
    }),
  );
}

void test("a short name padded with many marks under a group of many brackets is read about as fast as the name alone", () => {
  const groups = ["(a)".repeat(1_000)];
  const alone = timeOf(named("Number", { groups }));
  for (const padding of ["-", "- ", "-_", "*:", "ـ", "ـ "]) {
    assert.ok(
      timeOf(named(`Number${padding.repeat(4_000)}`, { groups })) < 3 * alone + 20,
      JSON.stringify(padding),
    );
  }
});

void test("a group padded with many marks is read about as fast as a group of as many words", () => {
  const alone = timeOf(named("Number", { groups: [`Card${" a".repeat(12_000)}`] }));
  for (const padding of ["-", "?", "- ", "*:"]) {
    assert.ok(
      timeOf(named("Number", { groups: [`Card${padding.repeat(24_000 / padding.length)}`] })) <
        3 * alone + 20,
      JSON.stringify(padding),
    );
  }
});

void test("a pile of combining marks split by invisible marks is read about as fast as as many letters", () => {
  const pile = `ب${"ّ⁠َ⁠".repeat(4_000)}`;
  const letters = "ب".repeat(16_000);
  assert.ok(
    timeOf(named("Number", { groups: [`Notes: ${pile}`] })) <
      3 * timeOf(named("Number", { groups: [`Notes: ${letters}`] })) + 20,
    "group",
  );
  assert.ok(
    timeOf(named("Number", { placeholder: pile })) <
      3 * timeOf(named("Number", { placeholder: letters })) + 20,
    "placeholder",
  );
});

void test("a pile of marks that NFKC makes from other characters, or that join a letter, is read about as fast as as many letters", () => {
  const letters = "ب".repeat(16_000);
  for (const unit of ["ﾞ́", "ﾟّ", "ﾞ", "\u0654\u0655", "\u0653\u064E\u0654\u0655"]) {
    const pile = `ب${unit.repeat(16_000 / unit.length)}`;
    assert.ok(
      timeOf(named("Number", { groups: [`Notes: ${pile}`] })) <
        3 * timeOf(named("Number", { groups: [`Notes: ${letters}`] })) + 20,
      `group ${JSON.stringify(unit)}`,
    );
    assert.ok(
      timeOf(named(`Number ${pile}`)) < 3 * timeOf(named(`Number ${letters}`)) + 20,
      `name ${JSON.stringify(unit)}`,
    );
  }
});

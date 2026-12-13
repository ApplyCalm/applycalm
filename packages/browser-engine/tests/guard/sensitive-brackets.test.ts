// The names of the fields only the person fills, from the council's ninth to twelfth rounds: any
// marks between a card and its name, a bracket left open in a group's name, an empty bracket, an
// Arabic count, an Arabic licence, a held Arabic question that asks a name and marks after unseen
// characters (README, ARCHITECTURE §4.4). Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FieldWords, isSensitive } from "../../src/guard/sensitive.ts";
import { fewestMs, shown, speedTest, within } from "./speed.ts";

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

void test("a mark after one or more unseen characters parts two words or joins no letter, either way, and a later mark after a hamza joins no Latin letter", () => {
  const hint = (placeholder: string) => named("Document", { tag: "textarea", placeholder });
  assert.deepEqual(
    agents([
      named("Password\u200B\u0301required"),
      named("Password\u200B\u200B\u0301required"),
      named("Card\u200B\u0301Name"),
      named("Card\u200D\u200B\u0301name"),
      named("Password\u200B\u0301Field"),
      named("Date of Birth\u200B\u0301Input"),
      named("Number", { groups: ["Payment (Card\u200B\u0301details)"] }),
      named("Name", { groups: ["Card\u200B\u0301details"] }),
      named("E\u200B\u0301mployee card: Name"),
      named("Number", {
        placeholder: "Num\u200B\u0301ber of countries your passport lets you visit",
      }),
      named("Card\u00AD\u0301name"),
      named("Card\u200B\u20DDname"),
      named("Card\u200B\u064Ename"),
      named("CVV\u200B\u0301code"),
      named("رقم هوي\u064E\u064F\u0650\u0651\u0658\u0654ة"),
      named("رقم الجو\u064E\u064F\u0650\u0651\u0658\u0654از"),
      hint("رقم هوي\u064E\u064F\u0650\u0651\u0301\u0654ة. لا تذكر مسافات"),
      named("رقم هوي\u200B\u0658\u0654ة"),
      named("رقم هوي\u200B\u200B\u0658\u0654ة"),
      hint("رقم هوي\u200B\u0301\u0654ة. لا تذكر مسافات"),
      named("رقمي\u200B\u0654 الوطني"),
      named("Passport number\u200B\u0655\u0301"),
      named("Passport number\u200B\u200B\u0655\u0301"),
      hint("Passport number\u200B\u0655\u0301. Do not include spaces"),
      named("Password\u200B\u0323\u0654"),
      named("Passport number\u200B\u0654\u0327"),
      named("Passport number\u200B\uFF9E\u0301"),
      named("IBAN\u2060\u200B\u0655\u0301"),
      named("Date of birth\u200B\u0655\u0308"),
    ]),
    [],
  );
});

void test("an Arabic vowel inside an English card's name, a longer Arabic count of a document's digits and an asylum seeker's or a protection seeker's ID are the person's", () => {
  assert.deepEqual(
    agents([
      named("Ca\u064Erd name"),
      named("Card: Na\u064Eme"),
      named("Ca\u0654rd: Name"),
      named("Bank a\u064E/c number"),
      named("رقم", { placeholder: "جواز السفر (العدد يجب أن يتكون من 9 أرقام)" }),
      named("الرقم على هوية طالب الحماية الدولية"),
      named("الرقم على هوية طالبا اللجوء"),
      named("الرقم على هوية طالبتا اللجوء"),
      named("الرقم على هوية طالبتين اللجوء"),
      named("الرقم على هوية طالب للجوء"),
    ]),
    [],
  );
});

void test("a student's ID, an employee card's name, a count of countries and a held question with a mark in it stay the agent's", () => {
  const names = [
    "الرقم على هوية الطالب",
    "الرقم على هوية طالب",
    "رقم هوية الطالب",
    "Employee card: Name",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), names);
  assert.deepEqual(
    agents([
      named("Number", { placeholder: "Number of countries your passport lets you visit" }),
      named("Do you have\u200B\u0301 a bank account? (select one)", list),
    ]),
    ["Number", "Do you have\u200B\u0301 a bank account? (select one)"],
  );
});

/** The fewest CPU milliseconds of three the guard takes to read `field`. */
const timeOf = (field: FieldWords) => fewestMs(() => isSensitive(field), shown(field));

// One test a padding, so each is timed within its own limit while the machine is busy.
for (const padding of ["-", "- ", "-_", "*:", "ـ", "ـ "]) {
  speedTest(
    `a short name padded with many ${JSON.stringify(padding)} under a group of many brackets is read about as fast as the name alone`,
    45,
    () => {
      const groups = ["(a)".repeat(1_000)];
      const alone = timeOf(named("Number", { groups }));
      within(
        timeOf(named(`Number${padding.repeat(4_000)}`, { groups })),
        alone,
        20,
        JSON.stringify(padding),
      );
    },
  );
}

speedTest(
  "a group padded with many marks is read about as fast as a group of as many words",
  65,
  () => {
    const alone = timeOf(named("Number", { groups: [`Card${" a".repeat(12_000)}`] }));
    for (const padding of ["-", "?", "- ", "*:"]) {
      within(
        timeOf(named("Number", { groups: [`Card${padding.repeat(24_000 / padding.length)}`] })),
        alone,
        20,
        JSON.stringify(padding),
      );
    }
  },
);

speedTest(
  "a pile of combining marks split by invisible marks is read about as fast as as many letters",
  40,
  () => {
    const pile = `ب${"\u0651\u2060\u064E\u2060".repeat(4_000)}`;
    const letters = "ب".repeat(16_000);
    within(
      timeOf(named("Number", { groups: [`Notes: ${pile}`] })),
      timeOf(named("Number", { groups: [`Notes: ${letters}`] })),
      20,
      "group",
    );
    within(
      timeOf(named("Number", { placeholder: pile })),
      timeOf(named("Number", { placeholder: letters })),
      20,
      "placeholder",
    );
  },
);

speedTest(
  "a long run of unseen characters with no mark after it, in words that hold a mark after one elsewhere, is read about as fast as as many letters",
  115,
  () => {
    const letters = `Card ${"a".repeat(16_000)} x\u200B\u0301`;
    for (const before of ["", "a", "a\u0301"]) {
      const run = `Card ${before}${"\u200B".repeat(16_000)} x\u200B\u0301`;
      within(timeOf(named(run)), timeOf(named(letters)), 20, `name ${JSON.stringify(before)}`);
      within(
        timeOf(named("Number", { groups: [run] })),
        timeOf(named("Number", { groups: [letters] })),
        20,
        `group ${JSON.stringify(before)}`,
      );
    }
  },
);

speedTest(
  "a name or a group of many marks after unseen characters is read about as fast as as many letters",
  110,
  () => {
    const letters = `Card ${"a".repeat(16_000)}`;
    for (const unit of [
      "\u200B\u0301",
      "a\u200B\u0301",
      "\u200B\u200B\u0655\u0301",
      "\u0301\u0302\u0303\u0304\u0305\u0306",
    ]) {
      const marks = `Card ${unit.repeat(16_000 / unit.length)}`;
      within(timeOf(named(marks)), timeOf(named(letters)), 20, `name ${JSON.stringify(unit)}`);
      within(
        timeOf(named("Number", { groups: [marks] })),
        timeOf(named("Number", { groups: [letters] })),
        20,
        `group ${JSON.stringify(unit)}`,
      );
    }
  },
);

speedTest(
  "a pile of marks that NFKC makes from other characters, or that join a letter, is read about as fast as as many letters",
  180,
  () => {
    const letters = "ب".repeat(16_000);
    for (const unit of ["ﾞ́", "ﾟّ", "ﾞ", "\u0654\u0655", "\u0653\u064E\u0654\u0655"]) {
      const pile = `ب${unit.repeat(16_000 / unit.length)}`;
      within(
        timeOf(named("Number", { groups: [`Notes: ${pile}`] })),
        timeOf(named("Number", { groups: [`Notes: ${letters}`] })),
        20,
        `group ${JSON.stringify(unit)}`,
      );
      within(
        timeOf(named(`Number ${pile}`)),
        timeOf(named(`Number ${letters}`)),
        20,
        `name ${JSON.stringify(unit)}`,
      );
    }
  },
);

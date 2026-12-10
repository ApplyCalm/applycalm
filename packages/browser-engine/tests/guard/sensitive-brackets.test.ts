// The names of the fields only the person fills, from the council's ninth round: any marks between
// a card and its name, a bracket left open in a group's name, an empty bracket, an Arabic count and
// a held Arabic question that asks a name (README, ARCHITECTURE §4.4). Made-up labels only.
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

void test("a report card's name, an employee's or a library's card with an empty bracket, a number on an employee's ID or a work licence, a count of countries and a held Arabic question stay the agent's", () => {
  const theirs = [
    named("Report card name"),
    named("Number", { groups: ["Employee card ()"] }),
    named("Number", { groups: ["Library card ()"] }),
    named("الرقم على هوية الموظف"),
    named("الرقم على رخصة العمل"),
    named("الرقم على رخصة مزاولة المهنة"),
    named("رقم", { placeholder: "عدد الدول التي يسمح جواز سفرك بدخولها" }),
    named("هل لديك حساب بنكي؟", list),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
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

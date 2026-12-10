// The fields only the person fills: a government ID, a date of birth, bank details or a password
// (README, ARCHITECTURE §4.4). Made-up labels only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FieldWords, isSensitive } from "../../src/guard/sensitive.ts";

const named = (name: string, more: Partial<FieldWords> = {}): FieldWords => ({ name, ...more });

/** The names of the fields of `fields` the guard leaves to the agent. */
const agents = (fields: readonly FieldWords[]) =>
  fields.filter((field) => !isSensitive(field)).map((field) => field.name);

/** The names of the fields of `fields` the guard keeps for the person. */
const persons = (fields: readonly FieldWords[]) =>
  fields.filter((field) => isSensitive(field)).map((field) => field.name);

void test("a password field is the person's, by its type, its autocomplete or its name", () => {
  assert.deepEqual(
    agents([
      named("", { type: "PASSWORD" }),
      named("Create one", { autocomplete: "new-password" }),
      named("Sign-in", { autocomplete: "section-apply current-password" }),
      named("Confirm password"),
      named("Passcode"),
      named("كلمة المرور"),
      named("كلمة السر"),
    ]),
    [],
  );
});

void test("a date of birth is the person's, in one field or in a group of lists", () => {
  assert.deepEqual(
    agents([
      named("Date of birth *"),
      named("Birth date"),
      named("Birthdate"),
      named("Birthday"),
      named("DOB"),
      named("D.O.B."),
      named("Year of birth"),
      named("Day", { groups: ["Personal details", "Date of birth"] }),
      named("Month", { groups: ["Birth date"] }),
      named("", { autocomplete: "bday-year" }),
      named("When", { autocomplete: "bday" }),
      named("تاريخ الميلاد"),
      named("تَارِيخ المِيلاد"),
      named("اليوم", { groups: ["تاريخ ميلادك"] }),
    ]),
    [],
  );
});

void test("a government ID number is the person's, by its own name or its group's", () => {
  assert.deepEqual(
    agents([
      named("Passport number"),
      named("Passport No."),
      named("Passport no"),
      named("Passport #"),
      named("Number", { groups: ["Passport"] }),
      named("Social Security Number"),
      named("SSN (last four)"),
      named("National Insurance number"),
      named("National ID"),
      named("Number", { groups: ["National identity"] }),
      named("Tax identification number"),
      named("Driver’s license number"),
      named("Driving licence number"),
      named("ID card number"),
      named("Identification number"),
      named("رقم الهوية الوطنية"),
      named("رقم جواز السفر"),
      named("الرقم القومي"),
      named("رقم الإقامة"),
      named("رقم السجل المدني"),
    ]),
    [],
  );
});

void test("bank details are the person's, by their names or the card's autocomplete", () => {
  assert.deepEqual(
    agents([
      named("IBAN"),
      named("Bank account number"),
      named("Holder", { groups: ["Bank details"] }),
      named("Account number"),
      named("Routing number"),
      named("Sort code"),
      named("SWIFT code"),
      named("BIC"),
      named("Card number"),
      named("Credit card"),
      named("CVV"),
      named("Name on card", { autocomplete: "cc-name" }),
      named("", { autocomplete: "cc-number" }),
      named("رقم الحساب البنكي"),
      named("الآيبان"),
      named("رقم البطاقة"),
    ]),
    [],
  );
});

void test("a field that only comes near those words is the agent's to fill", () => {
  assert.deepEqual(
    persons([
      named("First name", { autocomplete: "given-name", type: "text" }),
      named("Email", { autocomplete: "email", type: "email" }),
      named("Phone number", { type: "tel" }),
      named("Start date", { type: "date" }),
      named("Expected start date"),
      named("Date of graduation"),
      named("Place of birth"),
      named("Do you have a valid passport?"),
      named("Yes", { groups: ["Do you hold a passport?"] }),
      named("No", { groups: ["Passport"] }),
      named("Do you hold a full driving licence?"),
      named("Will you need visa sponsorship?"),
      named("Have you worked at a bank before?"),
      named("Years of experience with Swift"),
      named("PIN code"),
      named("Account manager experience"),
      named("Notice period", { autocomplete: "off" }),
      named("الاسم الأول"),
      named("تاريخ البدء"),
      named("هل لديك جواز سفر ساري؟"),
    ]),
    [],
  );
});

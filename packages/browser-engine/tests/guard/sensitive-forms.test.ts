// More forms of the names of the fields only the person fills, from the council's fourth round:
// an ID's number beside an employer's words, a document in brackets, Arabic for "your" and a
// question that asks for the thing after it (README, ARCHITECTURE §4.4). Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FieldWords, isSensitive } from "../../src/guard/sensitive.ts";

const named = (name: string, more: Partial<FieldWords> = {}): FieldWords => ({ name, ...more });
const list = { role: "combobox", tag: "select" };

/** The names of the fields of `fields` the guard leaves to the agent. */
const agents = (fields: readonly FieldWords[]) =>
  fields.filter((field) => !isSensitive(field)).map((field) => field.name);

void test("a tax number, a residence permit's or a routing number beside an employer's or an applicant's words, and a document in a group's brackets, are the person's", () => {
  assert.deepEqual(
    agents([
      named("Employee Tax No"),
      named("Applicant: Tax No"),
      named("Applicant Identity No"),
      named("Employee Taxpayer No"),
      named("Employee sin no"),
      named("Taxpayer code"),
      named("Employee Residence Permit No"),
      named("Staff Routing Number"),
      named("Number", { groups: ["Payment method (Card)"] }),
      named("Expiration date", { groups: ["Payment method (Card)"] }),
      named("Number", { groups: ["Direct deposit (Account)"] }),
      named("الرقم", { groups: ["وثيقة السفر (جواز السفر)"] }),
      named("Document number", { groups: ["Right to work document (e.g. passport)"] }),
      named("Expiry date", { groups: ["Card details"] }),
      named("Number", { groups: ["Card details"] }),
      named("If yes, licence number", { groups: ["Do you hold a valid driving licence?"] }),
    ]),
    [],
  );
});

void test("Arabic names a number, a card, a licence or a birth date of yours in any order, with a verb or a mark", () => {
  assert.deepEqual(
    agents([
      named("أدخل رقم بطاقتك"),
      named("رقم بطاقتك البنكية"),
      named("رقم بطاقتك؟"),
      named("أدخل رقم رخصتك"),
      named("رقم رخصتك؟"),
      named("رقم الرخصة؟"),
      named("رقم رخصة قيادتك"),
      named("بطاقة هويتك"),
      named("تاريخ انتهاء بطاقتك"),
      named("تاريخ ولادتك"),
      named("صاحب البطاقة", { groups: ["البطاقة"] }),
      named("تاريخ الصلاحية", { groups: ["البطاقة"] }),
      named("اسم بنكك"),
      named("الرقم الشخصي"),
    ]),
    [],
  );
  assert.equal(isSensitive(named("رقم رخصتك المهنية")), false);
});

void test("a question whether the person holds the thing is the agent's only when nothing follows it, and an abbreviation does not end it", () => {
  assert.deepEqual(
    agents([
      named("Do you have a bank account: select your bank", list),
      named("Do you have a bank account, if yes select your bank name", list),
      named("Do you have a bank account - select your bank", list),
      named("هل لديك حساب بنكي، اختر اسم البنك", list),
      named("Do you have a bank account? If yes, which one?", list),
      named("Do you have a bank account? If yes, select it", list),
      named("Do you have a bank account, if yes select your bank", list),
      named("هل لديك حساب بنكي، إن كان اختر اسم البنك", list),
      named("هل لديك حساب بنكي؟ إن وجد، اختره", list),
    ]),
    [],
  );
  const held = [
    named("Do you have a U.S. bank account?", list),
    named("Do you have a U.K. National Insurance number?", list),
    named("Do you have a U.S. driver's license number?", list),
    named("Yes", { role: "radio", groups: ["Do you have a U.S. bank account?"] }),
    named("Do you hold a passport? (required)", list),
    named("Do you have a valid ID, e.g. a passport or national ID card?", list),
  ];
  assert.deepEqual(
    agents(held),
    held.map(({ name }) => name),
  );
});

void test("a SWIFT code in capitals, an ID's or a licence's number in short forms, and a bank's account, a payment card and its parts are the person's", () => {
  assert.deepEqual(
    agents([
      named("SWIFT Code if outside the US"),
      named("SWIFT CODE if outside the US"),
      named("SWIFT Number for international recipients"),
      named("Passport ID"),
      named("Driver's license ID"),
      named("Passport No / Driving License"),
      named("ID No / Passport"),
      named("Passport No - 9 digits"),
      named("ID#"),
      named("A/C#"),
      named("DL#"),
      named("PPSN"),
      named("FIN Number"),
      named("Bank", list),
      named("البنك", list),
      named("المصرف", list),
      named("Checking account"),
      named("Savings account"),
      named("Payment card"),
      named("Name", { groups: ["Payment card"] }),
      named("MM/YY", { groups: ["Payment card"] }),
      named("Exp. Date", { groups: ["Card"] }),
      named("Your card's expiry date"),
      named("SS#"),
      named("S.S.N."),
      named("SS No."),
      named("Soc Sec No"),
      named("CNIC No."),
      named("CPR Number"),
    ]),
    [],
  );
});

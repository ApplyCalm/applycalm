// More forms of the names of the fields only the person fills, from the council's fourth and fifth rounds:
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

void test("a bank asked for in a question's brackets, a card's fee or its MM/YY, part of a tax code, a nested bracket and a verification code are the person's", () => {
  assert.deepEqual(
    agents([
      named("Do you have a bank account? (If applicable, what is the bank name?)", list),
      named("هل لديك حساب بنكي؟ (ما اسم البنك؟)", list),
      named("Number", { groups: ["Credit card processing details for the background check fee"] }),
      named("Enter the last four digits of the tax code assigned to you"),
      named("MM/YY", { groups: ["Card"], autocomplete: "off" }),
      named("Number", { groups: ["Payment method (Card (if applicable))"] }),
      named("Verification code", { autocomplete: "off" }),
      named("رمز التحقق"),
    ]),
    [],
  );
});

void test("a question with which, a library's or a student's card, a status after no, first aid and a warning across a line stay the agent's", () => {
  const theirs = [
    named("Yes", { role: "radio", groups: ["Do you have an ID card which is still valid?"] }),
    named("Number", { groups: ["Library membership (Card)"] }),
    named("رقم بطاقتك الطلابية"),
    named("رقم بطاقة الطالب"),
    named("Passport: No document available", { role: "checkbox" }),
    named("CPR No. (First aid training certificate)"),
    named("Cover letter", {
      tag: "TEXTAREA",
      placeholder: "Cover letter. Do\nnot include your SWIFT Code. Never paste credentials.",
    }),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
  );
});

void test("a card's MM/YY or name, an Arabic possessive, an Arabic group of details and an Arabic answer after yes are the person's", () => {
  assert.deepEqual(
    agents([
      named("MM/YY", { groups: ["Card"] }),
      named("MM/YY", { groups: ["Card details"] }),
      named("MM/YYYY", { groups: ["Card"] }),
      named("MM/YY", { groups: ["Payment method (Card)"] }),
      named("MM/YY", { groups: ["البطاقة"] }),
      named("Name", { groups: ["Card"] }),
      named("Name", { groups: ["Card details"] }),
      named("الاسم", { groups: ["البطاقة"] }),
      named("حسابك البنكي"),
      named("حسابك المصرفي"),
      named("بياناتك البنكية"),
      named("معلوماتك المصرفية"),
      named("بنكك"),
      named("مصرفك"),
      named("رقمك القومي"),
      named("رقمك السري"),
      named("رقم الوثيقة", { groups: ["هويتك"] }),
      named("رقم التصريح", { groups: ["إقامتك"] }),
      named("الرقم", { groups: ["تفاصيل البطاقة"] }),
      named("الرقم", { groups: ["بيانات الحساب"] }),
      named("إذا نعم، رقم الرخصة", { groups: ["هل لديك رخصة قيادة؟"] }),
      named("إن وجد، الرقم", { groups: ["هل لديك جواز سفر؟"] }),
      named("البنك الخاص بك؟", list),
      named("الرجاء، أدخل البنك", list),
      named("رقم الرخصة الخاص بك؟"),
    ]),
    [],
  );
});

void test("a question that goes on to ask after a colon, a bracket or a verb, a tax code to fill in, a warning across lines and dotted or short forms are the person's", () => {
  assert.deepEqual(
    agents([
      named("Do you have a bank account? (Bank name)", list),
      named("هل لديك حساب بنكي؟ (اسم البنك)", list),
      named("Do you have a bank account: specify your bank", list),
      named("Do you have a bank account, and what bank?", list),
      named("هل لديك حساب بنكي، اذكر اسم البنك", list),
      named("هل لديك حساب بنكي: اسم البنك", list),
      named("Fill in the tax code"),
      named("Type in the tax code"),
      named("Last 4 digits of the tax code"),
      named("Details", { tag: "TEXTAREA", placeholder: "Enter your SIN\nلا تضع مسافات" }),
      named("Details", { tag: "TEXTAREA", placeholder: "Enter your SIN\nDo\nnot include dashes" }),
      named("Details", { tag: "TEXTAREA", placeholder: "Enter your TIN (do  not include dashes)" }),
      named("Soc. Sec. No."),
      named("N.I. Number"),
      named("S.S. No."),
      named("I.D. Number"),
      named("ID Document Number"),
      named("Number", { groups: ["ID document"] }),
      named("Acc No."),
      named("Acc. No."),
      named("Select a bank", list),
      named("Direct deposit account"),
      named("Routing / ABA"),
      named("Number", { groups: ["Payment method (Card details)"] }),
    ]),
    [],
  );
});

void test("Arabic's your on any noun, a document in the field's own brackets, an Arabic verb after a mark or a joined letter, and dotted or Persian forms are the person's", () => {
  assert.deepEqual(
    agents([
      named("رقمك الوطني"),
      named("رقمك الضريبي"),
      named("رقمك المدني"),
      named("Travel document number (passport)"),
      named("Document number (passport)"),
      named("Number (passport)"),
      named("رقم الوثيقة (جواز السفر)"),
      named("الرقم", { groups: ["بيانات البطاقة"] }),
      named("الرقم", { groups: ["معلومات البطاقة"] }),
      named("هل لديك حساب بنكي وإذا نعم فاختر البنك", list),
      named("هل لديك حساب بنكي، فاختر بنكك", list),
      named("هل لديك حساب بنكي،اختر البنك", list),
      named("رقم المستند", { groups: ["رخصة قيادتك"] }),
      named("رقم التصريح", { groups: ["تصريح إقامتك"] }),
      named("Social Sec. #"),
      named("S.S. #"),
      named("Number", { groups: ["Bank (optional) details"] }),
      named("Write in the tax code from your P45"),
      named("Last 4 characters of the tax code"),
      named("تاریخ المیلاد"),
      named("الحساب البنکی"),
      named("کلمه المرور"),
      named("Pass\u00ADword"),
      named("IB\u2060AN"),
      named("OTP"),
      named("Enter the OTP sent to your phone"),
    ]),
    [],
  );
});

void test("C#, a payment card's industry, a sector named Bank, a contact number, a postal PIN and a held question with a verb in brackets stay the agent's", () => {
  const theirs = [
    named("Are you a C# developer?", list),
    named("Describe a C# project you built", { tag: "TEXTAREA" }),
    named("Have you built a C#/.NET API?"),
    named("Yes", { role: "radio", groups: ["Do you have a bank account? (select)"] }),
    named("نعم", { role: "radio", groups: ["هل لديك حساب بنكي؟ (اختر)"] }),
    named("Are you familiar with Payment Card Industry (PCI) standards?"),
    named("Experience with payment card processing"),
    named("Bank", { role: "radio", groups: ["Which sector do you work in?"] }),
    named("بنك", { role: "radio", groups: ["القطاع"] }),
    named("رقم شخصي للتواصل"),
    named("Pin No / Zip code"),
    named("Driving licence / no licence", { role: "checkbox" }),
    named("Full driving licence no points", { role: "checkbox" }),
    named("Vacancy ID#"),
    named("Rate your OTP performance"),
    named("Have you worked in an OTP (opioid treatment program)?"),
    named("Select bank holidays you can work", list),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
  );
});

void test("a no before any words or a mark, a bracket after another or left open, a follow-on question after a colon, and a PIN beside a postal warning are the person's", () => {
  assert.deepEqual(
    agents([
      named("Passport No ✱"),
      named("Passport No required"),
      named("ID No of applicant"),
      named("Account No for payroll"),
      named("Tax No in your country"),
      named("Passport No [required]"),
      named("Account\u2011No"),
      named("A/C-No."),
      named("Notes", { tag: "TEXTAREA", placeholder: "A/C No. (do not include spaces)" }),
      named("PIN No (4 digits; never use your postal code)"),
      named("Number", { groups: ["Payment method (Card) (required)"] }),
      named("Do you have a bank account: which bank?", list),
      named("Do you have a bank account (if yes select your bank?", list),
      named("OTP: 6-digit code", { autocomplete: "off" }),
      named("Danish CPR number (needed for course registration)"),
      named("Payment card processing PIN"),
      named("رمز البنك"),
    ]),
    [],
  );
});

void test("a diacritic in an Arabic warning, an employee's ID card in a placeholder, a personal mobile number and advice on the tax code stay the agent's", () => {
  const theirs = [
    named("نبذة عنك", { tag: "TEXTAREA", placeholder: "لَا تذكر تاريخ الميلاد هنا" }),
    named("ID", { placeholder: "Enter the number on your employee ID card" }),
    named("رقمك الشخصي للجوال", { type: "tel", autocomplete: "tel" }),
    named("Describe a time you advised a client on the tax code", { tag: "TEXTAREA" }),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
  );
});

void test("a long word in a placeholder is read in time", () => {
  const started = performance.now();
  isSensitive(named("Notes", { tag: "TEXTAREA", placeholder: "ب".repeat(200_000) }));
  isSensitive(named("Notes", { tag: "TEXTAREA", placeholder: "credit card risk ".repeat(10_000) }));
  assert.ok(performance.now() - started < 2000);
});

/** The fewest milliseconds of three the guard takes to read "Number" under a group named `group`. */
function timeUnder(group: string): number {
  return Math.min(
    ...[1, 2, 3].map(() => {
      const started = performance.now();
      isSensitive(named("Number", { groups: [group] }));
      return performance.now() - started;
    }),
  );
}

void test("a long bracket in a group's name is read about as fast as its words without the bracket", () => {
  const words = "w ".repeat(64_000);
  const plain = timeUnder(`Billing ${words}`);
  assert.ok(timeUnder(`Billing (${words})`) < 3 * plain);
});

void test("an answer after a mark, a cover letter's Arabic warning in brackets and Erlang's OTP stay the agent's", () => {
  const theirs = [
    named("Gender identity: No response", { role: "radio" }),
    named("Gender identity - No preference", { role: "radio" }),
    named("Voluntary self-identification: No disability", { role: "radio" }),
    named("Green Card - No sponsorship required", { role: "radio" }),
    named("EU Passport / No work permit needed", { role: "radio" }),
    named("نبذة عنك", { tag: "TEXTAREA", placeholder: "نبذة عنك (لا تذكر رقم هويتك هنا)" }),
    named("Years of experience with Elixir/OTP"),
    named("Have you worked with Erlang/OTP?"),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
  );
});

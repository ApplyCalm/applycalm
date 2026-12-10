// More forms of the names of the fields only the person fills, from the council's sixth and seventh
// rounds: OTP beside any words, a bracket in a group's name, a question that asks after its mark,
// and Arabic's "your" only on a noun (README, ARCHITECTURE §4.4). Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FieldWords, isSensitive } from "../../src/guard/sensitive.ts";

const named = (name: string, more: Partial<FieldWords> = {}): FieldWords => ({ name, ...more });
const list = { role: "combobox", tag: "select" };
const notes = (placeholder: string): FieldWords =>
  named("Details", { tag: "TEXTAREA", placeholder });

/** The names of the fields of `fields` the guard leaves to the agent. */
const agents = (fields: readonly FieldWords[]) =>
  fields.filter((field) => !isSensitive(field)).map((field) => field.name);

void test("OTP beside any words, a short name under a bracket in Arabic or before more words, and a bracket that asks after a held question are the person's", () => {
  assert.deepEqual(
    agents([
      named("6-digit OTP"),
      named("Login OTP"),
      named("Verify OTP"),
      named("OTP token"),
      named("Login code (OTP)"),
      named("What is your OTP?"),
      named("Digit 1", { groups: ["6-digit OTP"] }),
      named("الرقم", { groups: ["طريقة الدفع (البطاقة)"] }),
      named("التاريخ", { groups: ["البيانات الشخصية (الميلاد)"] }),
      named("الاسم", { groups: ["تفاصيل الراتب (البنك)"] }),
      named("Number", { groups: ["Payment method (Card) - required"] }),
      named("Number", { groups: ["Billing (Card) section"] }),
      named("Number", { groups: ["Payment (method (Card))"] }),
      named("Do you have a bank account? (If yes, specify)", list),
      named("Do you have a bank account? (If yes, which one?)", list),
      named("هل لديك حساب بنكي؟ (إذا نعم، اختر)", list),
      named("Do you have a bank account - which bank?", list),
      named("Do you have a bank account and which bank?", list),
      named("Do you have a bank account: bank name", list),
    ]),
    [],
  );
});

void test("Arabic's please and on before your card, A/C before a colon, a card's parts under its processing, a CPR number on a certificate and an I.D.'s no are the person's", () => {
  assert.deepEqual(
    agents([
      named("يرجى إدخال رقم رخصتك"),
      named("يرجى إدخال بنكك"),
      named("الاسم على بطاقتك"),
      named("A/C: Number"),
      named("A/C_No"),
      named("Number", { groups: ["A/C:"] }),
      named("MM/YY", { groups: ["Payment card processing"] }),
      named("Exp. Date", { groups: ["Credit card processing"] }),
      named("CPR number (as shown on your birth certificate)"),
      named("I.D. No"),
      named("S\u00ADIN"),
      named("إذا نعم, رقم الرخصة", { groups: ["هل لديك رخصة قيادة؟"] }),
      named("فرع البنك"),
      named("الحساب الجاري"),
      named("حساب التوفير"),
    ]),
    [],
  );
});

void test("a sign-in's second code, a government ID's short forms, a bank's routing and card, and a birth date's parts are the person's", () => {
  assert.deepEqual(
    agents([
      named("2FA code"),
      named("Authenticator code"),
      named("Security PIN"),
      named("Gov't ID"),
      named("Alien registration number"),
      named("USCIS Number"),
      named("BRP number"),
      named("TFN"),
      named("Unique Taxpayer Reference"),
      named("Bank routing"),
      named("ACH routing"),
      named("Routing / Transit"),
      named("Routing", { groups: ["Direct deposit"] }),
      named("Account", { groups: ["Direct deposit"] }),
      named("Bank card"),
      named("Name on bank card"),
      named("DD", { groups: ["Birth"] }),
      named("YYYY", { groups: ["Birth"] }),
    ]),
    [],
  );
});

void test("a held question's lone verb in brackets, a holder of a green card, a banker, a name on an account and an Arabic cover letter's warning stay the agent's", () => {
  const theirs = [
    named("Do you have a bank account? (select one)", list),
    named("هل أنت من حاملي البطاقة الخضراء؟", list),
    named("مصرفي", list),
    named("هل لديك حساب بنكي تحت اسم مختلف؟", list),
    named("هل لديك بطاقة هوية تحمل اسم والدك؟", list),
    named("Name", { groups: ["Library membership (Card)"] }),
    named("Number", { groups: ["Library membership (Card)"] }),
    notes("دونَ ذكر رقم هويتك"),
    named("Years of experience with Erlang/OTP"),
    named("On-time performance (OTP) %"),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
  );
});

void test("a no before a bracket or a word, OTP in Arabic, which after a dash, a hyphen inside a document's name, marks of direction and a sign-in's answer are the person's", () => {
  assert.deepEqual(
    agents([
      named("Proof of identity (Passport No)"),
      named("Passport No; expiry"),
      named("Input OTP"),
      named("رمز OTP"),
      named("\u202BOTP\u202C"),
      named("رقم \u202Bالهوية\u202C"),
      named("Do you have a bank account — which bank?", list),
      named("Do you hold a bank account (please select your bank)", list),
      named("هل لديك حساب بنكي، ما هو البنك؟", list),
      named("هل لديك حساب بنكي، وأي بنك؟", list),
      named("Yes", { role: "radio", groups: ["Do you have a bank account: which bank?"] }),
      named("Driver's-Licence-No"),
      named("Residence-permit no"),
      named("PIN No (4 digits, not your postal code)"),
      named("Last 4 of social"),
      named("A-Number"),
      named("Born on"),
      named("EID No."),
      named("BVN"),
      named("NIN"),
      named("Security answer"),
      named("Answer", { groups: ["Security question"] }),
    ]),
    [],
  );
});

void test("an employee's ID and a library card with a hyphen, a job's group, a SIM's or a report's card, an Arabic business card, a held question on a name and a document in a sentence stay the agent's", () => {
  const theirs = [
    named("Employee-ID No."),
    named("Library-card no."),
    named("Name", { groups: ["Credit Card Fraud Analyst (Chargebacks)"] }),
    named("Name", { groups: ["Credit Card Risk Analyst – Application details"] }),
    named("SIM card name"),
    named("Name", { groups: ["Report card"] }),
    named("MM/YY", { groups: ["Green card"] }),
    named("الاسم", { groups: ["بطاقة العمل"] }),
    named("نعم", { role: "radio", groups: ["هل لديك حساب بنكي بنفس اسم جواز السفر؟"] }),
    named("Number", { placeholder: "Number of countries your passport lets you visit" }),
    named("الرقم", { placeholder: "رقم الجوال المسجل في هويتك" }),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
  );
});

void test("a passport whose placeholder names its number, a card's number in a bracket, Arabic's \"my\" number or account, a held question that asks the holder's name, a number before its digit, a BIC with a bracket left open, an SMS code and a branch code under a deposit are the person's", () => {
  assert.deepEqual(
    agents([
      named("Passport", { placeholder: "Number" }),
      named("Payment card processing (enter the 16-digit number)"),
      named("رقمي الوطني"),
      named("حسابي البنكي"),
      named("هل لديك حساب بنكي، اسم صاحب الحساب؟", list),
      named("Passport No1"),
      named("BIC (8 or 11 characters"),
      named("SMS code", { groups: ["Verify your phone number"] }),
      named("كود التأكيد"),
      named("Branch code", { groups: ["Direct deposit"] }),
    ]),
    [],
  );
});

void test('Arabic\'s "digital" before no "the", a name as on a passport, a count of years in card processing and a contact card\'s name stay the agent\'s', () => {
  const theirs = [
    named("محتوى رقمي وطني"),
    named("Name as it appears on your passport"),
    named("Years in credit card processing (number of years)"),
    named("Name", { groups: ["Contact card"] }),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
  );
});

void test("a document a placeholder lists, a short name whose bracket is left open, Arabic's \"my\" code or bank, a bank asked for in a bracket or by its own name, billing details or a number after a card's work, an expense's card expiry, a document's number with marks and a personal number before a phone are the person's", () => {
  assert.deepEqual(
    agents([
      named("ID", { placeholder: "Passport or driver's licence" }),
      named("Number", { placeholder: "Passport, no spaces" }),
      named("Document number", { placeholder: "Driving licence - no dashes" }),
      named("رقم الوثيقة", { placeholder: "جواز السفر أو الإقامة" }),
      named("Number (16 digits", { groups: ["Card"] }),
      named("Date (DD/MM/YYYY", { groups: ["Birth"] }),
      named("Bank (select one"),
      named("رمزي السري"),
      named("اسم بنكي"),
      named("بنكي", list),
      named("هل لديك حساب بنكي، اسم بنكك؟", list),
      named("هل لديك حساب بنكي (اختر البنك)؟", list),
      named("هل لديك حساب بنكي،أي بنك؟", list),
      named("Do you have a bank account (which bank?)", list),
      named("Payment card processing billing details"),
      named("Credit card services, provide the number"),
      named("Number", { groups: ["Payment card processing - Visa"] }),
      named("Expense report: Card expiry"),
      named("Billing contact - Card MM/YY"),
      named("Passport-document-no"),
      named("الرقم الشخصي / جوال"),
    ]),
    [],
  );
});

void test("a Gulf country's ID, a state-issued ID, a travel document, a tax registration, an A-Number, a name as on the card, sign-in codes and a security answer, in English and Arabic, are the person's", () => {
  assert.deepEqual(
    agents([
      named("Saudi ID"),
      named("UAE ID"),
      named("State-issued ID"),
      named("Travel document number"),
      named("Tax registration number"),
      named("A-NUMBER"),
      named("USCIS#"),
      named("NI#"),
      named("Name as it appears on card"),
      named("A/C Holder"),
      named("Wire routing"),
      named("TOTP code"),
      named("Recovery code"),
      named("Login PIN"),
      named("Security question 1 answer"),
      named("رقم التعريف الضريبي"),
      named("رقم وثيقة السفر"),
      named("الهوية المدنية"),
      named("رقم الأحوال المدنية"),
      named("رمز الدخول"),
      named("رمز التفعيل"),
      named("كود لمرة واحدة"),
      named("إجابة سؤال الأمان"),
      named("الإجابة", { groups: ["سؤال الأمان"] }),
      named("رقم التوجيه"),
      named("كود السويفت"),
      named("بطاقة الدفع"),
      named("فرع المصرف"),
      named("الاسم كما هو على البطاقة"),
      named("اليوم", { groups: ["الولادة"] }),
    ]),
    [],
  );
});

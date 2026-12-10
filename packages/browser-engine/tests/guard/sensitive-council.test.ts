// More forms of the names of the fields only the person fills, from the council's sixth to eighth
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

void test("a name all in an open bracket, a number a passport shows, the number of a card in card work, a bank branch after a held question, my bank's details, a name printed on a card, ABA#, a date of your birth and an Arabic sign-in code are the person's", () => {
  assert.deepEqual(
    agents([
      named("(Number", { groups: ["Passport"] }),
      named("(MM/YY", { groups: ["Card"] }),
      named("(Number)", { groups: ["Passport"] }),
      named("Document number", { placeholder: "Enter the number shown on your passport" }),
      named("رقم الوثيقة", { placeholder: "أدخل الرقم الموجود في جواز سفرك" }),
      named("Credit card processing: Enter the number of your card"),
      named("هل لديك حساب بنكي، اسم فرع البنك؟", list),
      named("بيانات بنكي"),
      named("Name printed on card"),
      named("ABA#"),
      named("Date of your birth"),
      named("كود تسجيل الدخول"),
    ]),
    [],
  );
});

void test("a group whose bracket is left open around a closed one, a name that opens a bracket first, a number beside a document a name or placeholder spells out, Arabic's \"my\" at a phrase's end, a held question that asks a card's, a branch's or a holder's name, card work that asks your details, a report's card name after a mark, a travel document and a name as it is written on a card are the person's", () => {
  assert.deepEqual(
    agents([
      named("Number", { groups: ["Section (Card (16 digits)"] }),
      named("Number", { groups: ["Payment (Account (primary)"] }),
      named("Number", { groups: ["(Card (Visa) details"] }),
      named("Expiry", { groups: ["Billing (Card (Visa)"] }),
      named("تاريخ الانتهاء", { groups: ["الدفع (البطاقة (فيزا)"] }),
      named("(Bank"),
      named("(Bank (required)"),
      named("Your (Bank"),
      named("(البنك"),
      named("(رقم الرخصة"),
      named("(Date", { groups: ["Birth"] }),
      named("(التاريخ", { groups: ["الميلاد"] }),
      named("(الرقم", { groups: ["جواز السفر"] }),
      named("Number", { placeholder: "9-digit number on your passport" }),
      named("Number", { placeholder: "Passport - 9-digit number" }),
      named("ID", { placeholder: "Enter # from your passport" }),
      named("Driving licence (no # or spaces)", { placeholder: "Number" }),
      named("رقم", { placeholder: "الرقم الموجود على جواز السفر" }),
      named("الرقم", { placeholder: "الرقم المطبوع على رخصة القيادة" }),
      named("Number (passport"),
      named("Number (driver's licence"),
      named("رقم (جواز السفر"),
      named("سجلي المدني"),
      named("ضماني الاجتماعي"),
      named("تأميني الاجتماعي"),
      named("صاحب حسابي"),
      named("اسم صاحب حسابي"),
      named("رمز مروري"),
      named("رمز مرور"),
      named("هل لديك بطاقة دفع، اسم البطاقة؟", list),
      named("هل لديك حساب بنكي، اسم الفرع؟", list),
      named("هل لديك بطاقة ائتمان، اسم حاملها؟", list),
      named("Payment card processing: enter your details"),
      named("Credit card processing (Visa details)"),
      named("Expense report: Card name"),
      named("Billing contact: Card name"),
      named("Travel document", { placeholder: "Number" }),
      named("Document number", { groups: ["Travel document"] }),
      named("Travel document no"),
      named("Name as it is written on card"),
      named("رقم التعريف الشخصي"),
      named("اسمي على البطاقة"),
    ]),
    [],
  );
});

void test("a short name whose bracket is left open before its own words, a number a placeholder says is on a document, Arabic's \"my\" on a register, and my bank's name and a comma with no space before which bank in English as in Arabic are the person's", () => {
  assert.deepEqual(
    agents([
      named("Licence (no.", { groups: ["Driving licence"] }),
      named("Document (No.", { groups: ["Passport"] }),
      named("تاريخ (الانتهاء", { groups: ["البطاقة"] }),
      named("Value", { placeholder: "(Number", groups: ["Passport"] }),
      named("Enter your (bank", list),
      named("Number (as on your passport"),
      named("Number", { placeholder: "Enter the number on your passport" }),
      named("No.", { placeholder: "Number from your residence permit" }),
      named("#", { placeholder: "The number on your driving licence" }),
      named("رقم سجلي المدني"),
      named("اسم مصرفي"),
      named("Name of my bank"),
      named("My bank", list),
      named("Do you have a bank account,which bank?", list),
    ]),
    [],
  );
});

void test("a card's name after a colon, a slash or a spaced dash, a document's number whose placeholder counts its digits, a date of birth as the Maghreb words it and a bank's code by مصرف are the person's, while a gift card's name and a count of countries stay the agent's", () => {
  assert.deepEqual(
    agents([
      named("Card: Name"),
      named("Card / Name"),
      named("Card - Name"),
      named("رقم", { placeholder: "حسب جواز السفر (عدد الخانات سبع)" }),
      named("Number", { placeholder: "Passport, number of digits: 9" }),
      named("تاريخ الازدياد"),
      named("تاريخ ازديادك"),
      named("رمز المصرف"),
    ]),
    [],
  );
  const theirs = [
    named("Employee card: Name"),
    named("Gift card / Name"),
    named("رقم", { placeholder: "عدد الدول التي يسمح لك جواز سفرك بدخولها" }),
  ];
  assert.deepEqual(
    agents(theirs),
    theirs.map(({ name }) => name),
  );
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

void test("a long word before many empty brackets in a group's name is read about as fast as before as many words", () => {
  const word = "w".repeat(2_000);
  const plain = timeUnder(`${word}${" x".repeat(1_000)}`);
  assert.ok(timeUnder(`${word}${"()".repeat(1_000)}`) < 3 * plain + 5);
});

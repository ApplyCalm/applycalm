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

void test("a government ID, a birth date's part and bank details go to the person by their other common names", () => {
  assert.deepEqual(
    agents([
      named("Government ID"),
      named("Government-issued ID"),
      named("State ID number"),
      named("Civil ID"),
      named("Emirates ID"),
      named("Iqama number"),
      named("QID"),
      named("SIN"),
      named("NI number"),
      named("TIN"),
      named("Passport document number"),
      named("Birth month"),
      named("Birth year"),
      named("Bank name"),
      named("Account holder name"),
      named("Cardholder name"),
      named("Name on card"),
      named("Card expiration date"),
      named("CVV2"),
      named("BSB number"),
      named("IFSC code"),
      named("Transit number"),
      named("Verification code", { autocomplete: "one-time-code" }),
    ]),
    [],
  );
});

void test("a required mark, a bare no, a hyphen or a direction mark leaves the words the person's", () => {
  assert.deepEqual(
    agents([
      named("Passport No *"),
      named("Passport No:"),
      named("Residence permit no"),
      named("Account no"),
      named("Card no *"),
      named("Routing no"),
      named("Account#"),
      named("Date-of-birth"),
      named("National-ID"),
      named("Tax-ID"),
      named("Sort-code"),
      named("تاريخ‏ الميلاد"),
    ]),
    [],
  );
});

void test("a bare number under a group that names a document is its number, in English and Arabic", () => {
  assert.deepEqual(
    agents([
      named("Number", { groups: ["Passport details"] }),
      named("No.", { groups: ["Driving licence"] }),
      named("الرقم", { groups: ["جواز السفر"] }),
      named("رقم", { groups: ["رخصة القيادة"] }),
      named("الرقم", { groups: ["الإقامة"] }),
      named("Number", { placeholder: "Passport number" }),
    ]),
    [],
  );
});

void test("the Arabic names of the same fields are the person's as the English ones are", () => {
  assert.deepEqual(
    agents([
      named("سنة الميلاد"),
      named("شهر الميلاد"),
      named("يوم الميلاد"),
      named("تاريخ الولادة"),
      named("الهوية الوطنية"),
      named("بطاقة الهوية"),
      named("الهوية الإماراتية"),
      named("رقم الرخصة"),
      named("الرقم الضريبي"),
      named("التأمينات الاجتماعية"),
      named("رقم التأمين الاجتماعي"),
      named("كلمة سر"),
      named("الرقم السري"),
      named("رمز سري"),
      named("حساب بنكي"),
      named("حساب مصرفي"),
      named("البيانات البنكية"),
      named("تفاصيل البنك"),
      named("بطاقة ائتمان"),
      named("بطاقة الائتمان"),
      named("رمز السويفت"),
      named("آي بان"),
    ]),
    [],
  );
});

void test("an employer's own ID, a question naming a document as a choice, and words across a group are the agent's", () => {
  assert.deepEqual(
    persons([
      named("Employee ID number"),
      named("Student ID number"),
      named("Candidate ID number"),
      named("Referral ID number"),
      named("Why do you want to work at BIC?"),
      named("How did you hear about BIC?"),
      named("Swift code sample"),
      named("Link to Swift code samples"),
      named("Nursing license no"),
      named("Number of passports held", { groups: ["Passport"] }),
      named("Number of years held", { groups: ["Driving licence"] }),
      named("Number of public repos", { groups: ["GitHub account"] }),
      named("Do you have a valid ID card?", { role: "combobox", tag: "select" }),
      named("Do you hold a valid identity document?", { role: "checkbox" }),
      named("Yes", { role: "radio", groups: ["Do you have a National Insurance number?"] }),
      named("نعم", { role: "radio", groups: ["هل لديك رقم هوية؟"] }),
    ]),
    [],
  );
});

void test("a question about such a number asked in a text box still goes to the person", () => {
  assert.deepEqual(
    agents([
      named("Do you have a National Insurance number?", { role: "textbox" }),
      named("Do you have a National Insurance number?", { role: "combobox", tag: "input" }),
      named("Do you have a National Insurance number?", { role: "combobox" }),
    ]),
    [],
  );
});

void test("a choice that is no answer to a yes-or-no group, as a year, still goes to the person", () => {
  assert.deepEqual(
    agents([
      named("Year", {
        role: "combobox",
        tag: "select",
        groups: ["Could you confirm your date of birth?"],
      }),
      named("1990", { role: "radio", groups: ["Is this your year of birth?"] }),
      named("Day", { role: "listbox", groups: ["Do you know your date of birth?"] }),
    ]),
    [],
  );
});

void test("a choice that asks for the value politely is no yes-or-no question, and one about holding it is", () => {
  const select = { role: "combobox", tag: "select" };
  assert.deepEqual(
    agents([
      named("Can you select your birth year?", select),
      named("Could you select your bank name?", select),
      named("Would you confirm your date of birth?", select),
      named("Do you mind sharing your date of birth?", select),
      named("هل يمكنك اختيار سنة الميلاد؟", select),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Have you got a bank account?", select),
      named("Do you currently hold a National Insurance number?", select),
      named("هل تملك حساب بنكي؟", select),
    ]),
    [],
  );
});

void test("a short name read with its group's name, either way round, names the field's number", () => {
  assert.deepEqual(
    agents([
      named("Number", { groups: ["Card"] }),
      named("Number", { groups: ["Payment card"] }),
      named("Number", { groups: ["Account"] }),
      named("Number", { groups: ["Routing"] }),
      named("ID", { groups: ["Tax"] }),
      named("ID", { groups: ["National"] }),
      named("Date", { groups: ["Birth"] }),
      named("Year", { role: "combobox", tag: "select", groups: ["Birth"] }),
      named("Code", { groups: ["Sort"] }),
      named("التاريخ", { groups: ["الميلاد"] }),
      named("رقم", { groups: ["الحساب"] }),
      named("Value", { placeholder: "Number", groups: ["Passport"] }),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Number", { groups: ["Phone"] }),
      named("Date", { groups: ["Start"] }),
      named("ID", { groups: ["Employee"] }),
      named("Code", { groups: ["Promo"] }),
      named("Year", { groups: ["Graduation"] }),
    ]),
    [],
  );
});

void test("a BIC in a short name or beside a bank's words is the person's, and a company of that name is the agent's", () => {
  assert.deepEqual(
    agents([
      named("BIC (optional)", { autocomplete: "off" }),
      named("Bank BIC"),
      named("BIC (SWIFT)"),
      named("Bank identifier code (BIC)"),
      named("Please enter your bank's BIC"),
    ]),
    [],
  );
  assert.deepEqual(
    persons([named("Why do you want to work at BIC?"), named("How did you hear about BIC?")]),
    [],
  );
});

void test("the short and marked forms of those names are the person's, and an ID an employer gives and a tin in a question are the agent's", () => {
  assert.deepEqual(
    agents([
      named("D/O/B"),
      named("D-O-B"),
      named("Passport No (required)"),
      named("Account No (10 digits)"),
      named("Routing No (9 digits)"),
      named("Card No (16 digits)"),
      named("Transit no"),
      named("Transit no *"),
      named("Passport document no"),
      named("ID No."),
      named("ID #"),
      named("Account num"),
      named("Card num"),
      named("Card security code"),
      named("Bank code"),
      named("Bank branch"),
      named("Your TIN"),
      named("Tax identification number (TIN)"),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Application ID number"),
      named("Requisition ID #"),
      named("Job ID #"),
      named("Reference ID no."),
      named("Years of experience with tin plating", { role: "spinbutton" }),
      named("Explain sin and cos in one line"),
    ]),
    [],
  );
});

void test("Arabic names a card's expiry and holder, a civil ID, a bank's name and a birth date's part as English does", () => {
  assert.deepEqual(
    agents([
      named("تاريخ انتهاء صلاحية البطاقة", { placeholder: "MM/YY", autocomplete: "off" }),
      named("تاريخ انتهاء البطاقة"),
      named("اسم حامل البطاقة"),
      named("الاسم على البطاقة"),
      named("بطاقة خصم"),
      named("البطاقة البنكية"),
      named("البطاقة المدنية"),
      named("الرقم المدني"),
      named("رقم سجل مدني"),
      named("اسم البنك"),
      named("اسم المصرف"),
      named("اسم صاحب الحساب"),
      named("سنة ميلادك"),
      named("شهر ميلادك"),
      named("يوم ميلادك"),
      named("عام الميلاد"),
      named("رقم قومي"),
      named("رقم وطني"),
      named("هوية مقيم"),
      named("رقم رخصة القيادة"),
    ]),
    [],
  );
  // A licence for work and the number of an address are the agent's, as they are in English.
  assert.deepEqual(
    persons([
      named("رقم رخصة التمريض"),
      named("رقم رخصة مزاولة المهنة"),
      named("الرقم", { groups: ["عنوان الإقامة"] }),
      named("الرقم", { groups: ["الرخصة المهنية"] }),
    ]),
    [],
  );
});

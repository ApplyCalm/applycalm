// The fields only the person fills: a government ID, a date of birth, bank details or a password
// (README, ARCHITECTURE §4.4). Made-up labels only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type FieldWords,
  isNumberName,
  isSensitive,
  isShortName,
  namesADocument,
  wholeOnly,
} from "../../src/guard/sensitive.ts";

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
      named("Do you have a bank account? If yes, select your bank name", select),
      named("هل لديك حساب بنكي؟ إن كان، اختر اسم البنك", select),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Have you got a bank account?", select),
      named("Do you currently hold a National Insurance number?", select),
      named("هل تملك حساب بنكي؟", select),
      named("Do you hold a passport? (Select one)", select),
    ]),
    [],
  );
});

void test("a bank names such a field only as a whole name, in English and in Arabic", () => {
  for (const name of ["Bank", "bank", "البنك", "بنكي"]) assert.equal(wholeOnly(name), true, name);
  for (const name of ["Bank account", "IBAN", "bank IBAN", "حساب بنكي"])
    assert.equal(wholeOnly(name), false, name);
});

void test("a short name is one a group's words make name such a field, read both ways where it holds an odd mark", () => {
  const hidden = String.fromCharCode(0x200b, 0x301);
  const short = ["Number", "No.", "(Number)", "Expiry date", "Day", "الرقم", "Licence number"];
  for (const name of [...short, `Num${hidden}ber`]) {
    assert.equal(isShortName(name), true, name);
    assert.ok(
      ["Passport", "Card", "Birth", "Account", "جواز السفر"].some(
        (group) => isSensitive({ name, groups: [group] }) && !isSensitive({ name }),
      ),
      name,
    );
  }
  for (const name of ["Notice period", "Swift", "Phone number", "Number of staff", "Card"]) {
    assert.equal(isShortName(name), false, name);
    for (const group of ["Passport", "Card", "Birth", "Account"])
      assert.equal(isSensitive({ name, groups: [group] }), false, `${name} under ${group}`);
  }
});

void test("a number's name and a document's group are those the guard reads together, in either language", () => {
  const numbers = ["No.", "#", "ID", "رقم", "الرقم", "Licence number", "(Number)"];
  const documents = [
    "Passport",
    "جواز السفر",
    "Driver's licence (UK)",
    "الإقامة",
    "Passport details",
  ];
  for (const name of numbers) {
    assert.equal(isNumberName(name), true, name);
    for (const group of documents) {
      assert.equal(namesADocument(group), true, group);
      assert.equal(isSensitive({ name, groups: [group] }), true, `${name} under ${group}`);
    }
  }
  for (const name of ["Expiry date", "Day", "No", "Number of staff", "Passport"])
    assert.equal(isNumberName(name), false, name);
  for (const group of ["Card", "Employee ID card", "Account", "رخصة العمل", "Number"])
    assert.equal(namesADocument(group), false, group);
});

void test("an age asked by a day, a month and a year is a date of birth, in English and Arabic", () => {
  assert.deepEqual(
    agents([
      named("Age Day"),
      named("Age* Month"),
      named("Year", { groups: ["Your age"] }),
      named("العمر Day", { groups: ["العمر"] }),
      named("العمر Date", { groups: ["العمر"], placeholder: "DD/MM/YYYY" }),
      named("اليوم", { groups: ["العمر"] }),
      named("السنة", { groups: ["عمرك"] }),
    ]),
    [],
  );
});

void test("an age in years, an age group taught and a word that ends in age stay the agent's", () => {
  assert.deepEqual(
    persons([
      named("Age"),
      named("Age (years)"),
      named("Are you 18 years of age or older?"),
      named("Age / Year group you can teach"),
      named("Day", { groups: ["Language"] }),
      named("Date", { groups: ["This role is for people over 18 years of age"] }),
      named("العمر"),
      named("العمر (بالسنوات)"),
      named("العمر سنة"),
    ]),
    [],
  );
});

void test("a password's autocomplete keeps a field the person's, whatever its name or its tag", () => {
  assert.deepEqual(
    agents([named("Email*", { tag: "textarea", autocomplete: "new-password" })]),
    [],
  );
});

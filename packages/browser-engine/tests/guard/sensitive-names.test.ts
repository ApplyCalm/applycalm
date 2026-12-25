// The short, marked and other names of the fields only the person fills, and the near words that
// stay the agent's (README, ARCHITECTURE §4.4). Made-up labels only (AGENTS.md, rule 8).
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
      named("Number", { groups: ["Identification"] }),
      named("Number", { groups: ["Identity"] }),
      named("Number", { groups: ["ID"] }),
      named("Number", { groups: ["Proof of identity"] }),
      named("Number", { groups: ["Photo ID"] }),
      named("Number", { groups: ["Document proving your identity"] }),
      named("Number", { groups: ["Identification document"] }),
      named("Licence no", { groups: ["Driving licence"] }),
      named("License number", { groups: ["Driver's license"] }),
      named("License #", { groups: ["Driver's license"] }),
      named("Document number", { groups: ["Passport"] }),
      named("Document number (required)", { groups: ["Passport"] }),
      named("Number (required)", { groups: ["Card"] }),
      named("ID", { groups: ["Passport"] }),
      named("ID", { groups: ["Residence permit"] }),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Number", { groups: ["Phone"] }),
      named("Date", { groups: ["Start"] }),
      named("ID", { groups: ["Employee"] }),
      named("ID"),
      named("Number", { groups: ["Requisition ID"] }),
      named("Code", { groups: ["Promo"] }),
      named("Year", { groups: ["Graduation"] }),
      named("Name", { groups: ["Passport"] }),
      named("Date", { groups: ["Passport details"] }),
      named("License number", { groups: ["Nursing"] }),
    ]),
    [],
  );
});

void test("a BIC, a SWIFT code or a CSC in a short name or beside a bank's or a card's words is the person's, as a CVV always is, and a company or code of that name is the agent's", () => {
  assert.deepEqual(
    agents([
      named("BIC (optional)", { autocomplete: "off" }),
      named("Bank BIC"),
      named("BIC (SWIFT)"),
      named("Bank identifier code (BIC)"),
      named("Please enter your bank's BIC"),
      named("BIC (8 or 11 characters)"),
      named("Your BIC"),
      named("SWIFT code (optional)"),
      named("SWIFT code for international wire transfers", { autocomplete: "off" }),
      named("Card CVV"),
      named("CVC code"),
      named("What's the CVV on the back?"),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Why do you want to work at BIC?"),
      named("How did you hear about BIC?"),
      named("Have you worked at CSC?"),
      named("Link to Swift code"),
      named("Share a Swift code snippet"),
    ]),
    [],
  );
});

void test("the short and marked forms of those names are the person's", () => {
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
      named("Identity No."),
      named("Personal ID"),
      named("National Number"),
      named("Passport No (optional)"),
      named("Value", { placeholder: "Enter your national ID number as printed on your card" }),
      named("Value", { tag: "INPUT", placeholder: "Passport number, don't include spaces" }),
      named("Value", { placeholder: "Do not include spaces in your passport number" }),
      named("Value", { tag: "INPUT", placeholder: "لا تضع مسافات في رقم الهوية" }),
      named("Tax number"),
      named("When were you born?"),
      named("Sin number"),
      named("Tin Number"),
      named("Card PIN"),
      named("PIN number"),
    ]),
    [],
  );
});

void test("an ID an employer gives, a tin in a question and a text area's warning are the agent's", () => {
  assert.deepEqual(
    persons([
      named("Application ID number"),
      named("Requisition ID #"),
      named("Job ID #"),
      named("Reference ID no."),
      named("Years of experience with tin plating", { role: "spinbutton" }),
      named("Explain sin and cos in one line"),
      named("How do B-trees work?"),
      named("Green Card holder", { role: "radio", groups: ["Work authorization"] }),
      named("Green Card holder?", { role: "combobox", tag: "select" }),
      named("Cover letter", {
        tag: "TEXTAREA",
        placeholder: "Please do not include your date of birth or bank details",
      }),
      named("About you", { tag: "TEXTAREA", placeholder: "Don’t share your passport number here" }),
      named("نبذة عنك", { tag: "TEXTAREA", placeholder: "لا تذكر رقم هويتك هنا" }),
    ]),
    [],
  );
  // A text area the read names only by its placeholder keeps that name, as the guard keeps a field
  // it cannot tell.
  const warning = "Please do not enter your date of birth";
  assert.deepEqual(agents([named(warning, { tag: "TEXTAREA", placeholder: warning })]), []);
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
      named("متى ولدت؟"),
      named("المعلومات البنكية"),
      named("بيانات البنك"),
      named("رقم الرخصة (مطلوب)"),
      named("رقم رخصة السائق", { autocomplete: "off" }),
      named("الرقم", { groups: ["رخصة السائق"] }),
      named("رقم هوية المتقدم"),
      named("رقم هوية المرشح"),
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
      named("رقم هوية الموظف"),
    ]),
    [],
  );
});

void test("a group's bracket, a dotless no, a card's expiry and Arabic's security code and document numbers count, and an employer's ID and a holding question's No stay the agent's", () => {
  assert.deepEqual(
    agents([
      named("Number", { groups: ["Card (optional)"] }),
      named("Number", { groups: ["Account (required)"] }),
      named("Num", { groups: ["Account"] }),
      named("ID No"),
      named("ID No *"),
      named("Identity No"),
      named("Tax No"),
      named("PIN No"),
      named("Sin no"),
      named("NI No."),
      named("NI #"),
      named("Please provide the SWIFT code for payroll"),
      named("Expiration", { groups: ["Card"] }),
      named("Expiration date", { groups: ["Payment card"] }),
      named("Expiry date", { groups: ["Card"] }),
      named("Do you have a bank account? Select your bank", { role: "combobox", tag: "select" }),
      named("رقم الوثيقة", { groups: ["جواز السفر"] }),
      named("رقم التصريح", { groups: ["تصريح الإقامة"] }),
      named("الرقم", { groups: ["بيانات الإقامة"] }),
      named("رمز الأمان"),
      named("رمز أمان البطاقة"),
      named("البيانات المصرفية"),
      named("تاريخ الانتهاء", { groups: ["البطاقة"] }),
      named("انتهاء الصلاحية", { groups: ["البطاقة"] }),
      named("أدخل رمز BIC الخاص بالبنك"),
      named("Details", { placeholder: "يرجى إدخال رقم الحساب البنكي الخاص بك" }),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Employee ID No"),
      named("Staff ID #"),
      named("الرقم", { groups: ["هوية الموظف"] }),
      named("No.", { role: "radio", groups: ["Do you have a valid ID card?"] }),
      named("No.", { role: "radio", groups: ["Do you have a passport?"] }),
      named("Expiration", { groups: ["Offer"] }),
      named("تاريخ الانتهاء", { groups: ["العقد"] }),
    ]),
    [],
  );
});

void test("other short forms and countries' names of an ID's or an account's number and an Arabic number of yours are the person's, and a social account's or an employee card's number is the agent's", () => {
  assert.deepEqual(
    agents([
      named("Passport no, if any"),
      named("Passport no?"),
      named("ID No:"),
      named("رقم هويتك"),
      named("أدخل رقم هويتك الوطنية"),
      named("رقم إقامتك"),
      named("رقم بطاقتك"),
      named("رقم رخصتك"),
      named("رقم تصريح الإقامة"),
      named("SWIFT code of your branch"),
      named("SWIFT code if outside the US"),
      named("Name of bank"),
      named("Bank A/C number"),
      named("A/C No."),
      named("Acct #"),
      named("Routing/ABA number"),
      named("ABA number"),
      named("DL Number"),
      named("Driver's Lic. #"),
      named("NRIC No."),
      named("NRIC/FIN"),
      named("IC No."),
      named("HKID No."),
      named("Aadhaar Number"),
      named("PAN Number"),
      named("PPS Number"),
      named("PAN card"),
      named("Name on credit card"),
      named("Credit card"),
      named("Credit card details"),
      named("Tax code"),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Have you done security code review?"),
      named("Experience with the tax code"),
      named("Number", { groups: ["Twitter account"] }),
      named("Number", { groups: ["Employee card"] }),
      named("Number", { groups: ["Library card"] }),
      named("Name", { groups: ["Apply for Credit Card Risk Analyst"] }),
      named("رقم رخصتك المهنية"),
    ]),
    [],
  );
});

void test("a tax code or a credit card the form asks for and a member's account number are the person's, and a job named after a credit card is the agent's", () => {
  assert.deepEqual(
    agents([
      named("Please enter the tax code"),
      named("Enter the tax code assigned to you"),
      named("Member account number"),
      named("User account number"),
      named("Credit card to charge"),
      named("Credit card on file for the background check fee"),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Knowledge of the tax code"),
      named("Name", { groups: ["Credit Card Operations Manager"] }),
      named("Experience with credit card processing"),
    ]),
    [],
  );
});

void test("an employee's passport, routing or account number, a document named in brackets, a text area's placeholder before its warning, a bank to choose after a yes, an Arabic number before a comma and a one-time password are the person's", () => {
  assert.deepEqual(
    agents([
      named("Employee Passport No"),
      named("Employee routing number"),
      named("Employee account number"),
      named("Student account number"),
      named("Number", { groups: ["Travel document (passport)"] }),
      named("Verification details", {
        tag: "TEXTAREA",
        placeholder: "Passport number (do not include spaces)",
      }),
      named("Do you have a bank account? If yes, select the bank", {
        role: "combobox",
        tag: "select",
      }),
      named("رقم هويتك، إن وجد"),
      named("رقم هويتك."),
      named("OTP"),
      named("One-time code"),
    ]),
    [],
  );
  assert.deepEqual(
    persons([
      named("Do you have a U.S. Social Security Number?", { role: "combobox", tag: "select" }),
      named("Number", { groups: ["Employee card"] }),
      named("LinkedIn account number"),
      named("Gift card number"),
      named("Cover letter", { tag: "TEXTAREA", placeholder: "Do not include your date of birth" }),
    ]),
    [],
  );
});

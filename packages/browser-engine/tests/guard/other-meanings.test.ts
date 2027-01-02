import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../../src/elements.ts";
import { isPersonsField } from "../../src/guard/odd.ts";
import { type FieldWords, isSensitive } from "../../src/guard/sensitive.ts";
import { fewestMs, shown, speedTest, within } from "./speed.ts";

const asks = (name: string, more: Partial<FieldWords> = {}): boolean =>
  isSensitive({ name, role: "textbox", ...more });

void test("a short name of a number is read over where the label says it is something else", () => {
  for (const name of [
    "Expected monthly salary in NIS",
    "Salary expectations (NIS)",
    "Expected salary, NIS",
    "Hourly rate / NIS",
    "Current compensation NIS",
    "Desired salary (gross, NIS per month)",
    "How much do you want to earn? (NIS per hour)",
    "Do you have a BSN degree?",
    "Do you have a BSN or MSN?",
    "BSN, RN or ADN",
    "Highest nursing degree (ADN/BSN/MSN)",
    "Are you enrolled in a BSN program?",
    "Year you finished your BSN degree",
    "Do you hold a current CNP license?",
    "Are you CNP certified?",
    "How many PIs have you supported?",
    "Names of the PIs you have worked with",
    "Experience with NIS 2",
    "NIS 2",
    "NIS2 compliance",
    "NIS directive experience",
    "Did you take the OIB exam?",
    "Were you a KTP associate?",
    "Expected salary with CPF contributions",
    "Country (BLZ)",
    "Years of experience with BI and CI",
    "Parol evidence experience",
    "Salary in shekels (NIS)",
    "Are you comfortable with a salary of 9000 NIS?",
    "Bachelor of Science in Nursing (BSN)",
    "Are you a BSN-prepared nurse?",
    "PI's supported",
    "NIS-2 experience",
    "Knowledge of NIS2/DORA",
    "NIS 2 Directive",
    "Work with a pen and nib",
  ]) {
    assert.equal(asks(name), false, name);
    assert.equal(asks(name, { role: "checkbox" }), false, name);
    assert.equal(asks("Yes", { role: "radio", groups: [name] }), false, name);
  }
});

void test("a short name of a number stays the person's alone, among its own language's words and beside a number or an identity", () => {
  for (const name of [
    "NIS",
    "PIS",
    "BSN",
    "CNP",
    "OIB",
    "CPF",
    "KTP",
    "BLZ",
    "PIN",
    "NIS *",
    "(BSN)",
    "Your BSN",
    "What is your BSN?",
    "What is your BSN? (needed to pay your salary)",
    "What is your NIS? Salary is paid with it",
    "NIS for salary administration",
    "NIS number",
    "NIS No.",
    "BSN number (degree programme)",
    "BSN / ID number",
    "CNP (national ID) of the licence holder",
    "PIS number",
    "PIS/PASEP",
    "Número do NIS",
    "NIS do trabalhador",
    "Salário e NIS",
    "Wat is je BSN?",
    "BSN van de student",
    "CNP-ul titularului",
    "OIB nositelja",
    "Tax number (NIS)",
    "NIS insurance number, salary",
    "CPF contributions number",
    "Do you have a Dutch BSN?",
    "OIB / tax ID",
    "NIS (social security)",
    "Salary (NIS) and ID",
    "nib",
    "Your PIN",
    "Enter your NIE",
  ])
    assert.equal(asks(name), true, name);
});

void test("an amount in NIS to write in numbers is money where the whole label says so", () => {
  for (const name of [
    "Expected monthly salary in NIS (numbers only)",
    "Salary in NIS (numbers only) *",
    "Your current gross salary in NIS (please enter numbers only)",
    "Desired salary in NIS per month (numbers only)",
    "Expected salary in NIS, whole numbers only",
    "Expected salary in NIS - numbers only please",
    "Expected salary in NIS. Numbers only.",
    "Hourly rate in NIS: only numbers",
    "Monthly pay in NIS [numbers only]",
    "Salary expectations in NIS (only whole numbers)",
  ])
    assert.equal(asks(name), false, name);
  for (const name of [
    "For salary payment, fill in NIS (numbers only)",
    "Enter your NIS. Salary in NIS (numbers only)",
    "Expected salary in NIS (numbers only), and your NIS",
    "Salary and your number in NIS (numbers only)",
    "Salary paid in NIS (numbers only)",
    "Salary in NIS (numbers only of your ID)",
    "Salary, NIS (numbers only)",
    "NIS (numbers only)",
    "National insurance number (numbers only)",
    "Salário mensal em NIS (somente números)",
  ])
    assert.equal(asks(name), true, name);
});

void test("a choice named by such a name alone is an answer, unless it speaks of the number", () => {
  const groups = ["Which of these do you have?"];
  for (const name of ["BSN", "NIS 2", "CNP", "PIs", "NIS", "OIB", "KTP", "BI", "CI"])
    for (const role of ["radio", "checkbox", "option"])
      assert.equal(asks(name, { role, groups }), false, `${role} ${name}`);
  // Niš is a city, which a list of them writes without its mark too.
  for (const name of ["Niš", "Nis", "Niš, Serbia", "University of Niš"])
    assert.equal(asks(name, { role: "option", groups: ["City"] }), false, name);
  assert.equal(asks("Nis"), true);
  assert.equal(asks("BSN number", { role: "radio", groups }), true);
  assert.equal(asks("BSN", { role: "radio", groups: ["Burgerservicenummer"] }), true);
});

void test("Pincode beside a word of an address is India's postal code, and one of a secret is not", () => {
  for (const name of [
    "ZIP / Pincode",
    "Pincode / Postal code",
    "Pincode (postal)",
    "Address with pincode",
    "Pincode of your area",
    "City and pincode",
    "State, Pincode",
    "Postal Pincode",
    "PIN / ZIP",
    "Pincode of residence",
  ])
    assert.equal(asks(name), false, name);
  for (const name of [
    "Pincode",
    "Pincode *",
    "Your pincode",
    "Enter the pincode sent to your email address",
    "Pincode of your bank card",
    "Card pincode and city",
    "Login pincode",
    "Je pincode",
    "Pincode van je pas",
    "Adres en pincode",
    "SMS pincode, city",
    "City of your bank and pincode",
    "6 digit pincode",
  ])
    assert.equal(asks(name), true, name);
});

/** The guard's word on the field `name` among the text fields named `others`. */
const amongOthers = (name: string, others: readonly string[]): boolean => {
  const lines = others.map(
    (other, at) => `- textbox ${JSON.stringify(other)} [ref=e${String(at)}]`,
  );
  const tree = [...lines, `- textbox ${JSON.stringify(name)} [ref=e99]`].join("\n");
  const seen = elementsOf(tree).get("e99");
  assert.ok(seen);
  return isPersonsField({ ...seen, tag: "input" });
};

const LINKS = ["Email", "LinkedIn", "Website", "Portfolio", "GitHub"];
const ENGLISH = ["First name", "Last name", "Address line", "City", "Country"];

void test("Pincode, BI and CI alone are the person's on every form, whatever its other fields are named", () => {
  assert.equal(amongOthers("BI", ["Nome completo", ...LINKS]), true);
  assert.equal(amongOthers("CI", ["Nume", ...LINKS]), true);
  assert.equal(amongOthers("Pincode", ["Naam", ...LINKS]), true);
  for (const name of ["Pincode", "Pincode *", "BI", "CI", "PIN", "BSN", "NIS", "PAN"])
    for (const others of [ENGLISH, LINKS, []]) assert.equal(amongOthers(name, others), true, name);
  assert.equal(amongOthers("ZIP / Pincode", LINKS), false);
  // A frame's fields stand in the page's read, so one that asks for a code stands beside its form.
  const names = ENGLISH.map((name, at) => `- textbox "${name}" [ref=e${String(at)}]`);
  const framed = '- iframe [ref=e90]:\n  - generic [ref=f1e1]:\n    - textbox "Pincode" [ref=f1e2]';
  const seen = elementsOf([...names, framed].join("\n")).get("f1e2");
  assert.ok(seen);
  assert.equal(isPersonsField({ ...seen, tag: "input" }), true);
});

void test("Pincode in a group that asks for a code sent to the person is the person's, and one in an address is not", () => {
  for (const group of ["Verify your phone", "Enter the code we sent to your phone"]) {
    const field = `- group "${group}":\n  - textbox "Pincode" [ref=e98]`;
    const names = ENGLISH.map((name, at) => `- textbox "${name}" [ref=e${String(at)}]`);
    const seen = elementsOf([...names, field].join("\n")).get("e98");
    assert.ok(seen);
    assert.equal(isPersonsField({ ...seen, tag: "input" }), true, group);
  }
  assert.equal(asks("Pincode", { groups: ["Permanent address"] }), false);
});

void test("a currency, a degree and a country's code are no private number in an English label", () => {
  const codes = [...Intl.supportedValuesOf("currency"), "NIS"];
  for (const code of codes) assert.equal(asks(`Expected monthly salary in ${code}`), false, code);
  for (const degree of "BSN MSN ADN CNP CNA PHD MBA CPA CNS OIB KTP".split(" "))
    assert.equal(asks(`Do you have a ${degree} degree?`), false, degree);
  for (const code of ["BLZ", "BEL", "NIC", "PAN", "TUN"])
    assert.equal(asks(`Country (${code})`), false, code);
});

speedTest("a label of short names is read in time that grows with its length alone", 40, () => {
  for (const part of ["NIS ", "salary in ", "BSN or ", "PIs", "Pincode ", "salary NIS, "]) {
    const [short, long] = [2_000, 8_000].map((size) => part.repeat(size / part.length));
    const took = (name: string) => fewestMs(() => asks(name), shown(name));
    within(took(`${long}!`), 4 * took(`${short}!`), 20, shown(long));
  }
});

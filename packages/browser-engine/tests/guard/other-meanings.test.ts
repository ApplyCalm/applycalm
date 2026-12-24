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
const amongOthers = (name: string, others: readonly string[], more = ""): boolean => {
  const lines = others.map(
    (other, at) => `- textbox ${JSON.stringify(other)} [ref=e${String(at)}]`,
  );
  const tree = [...lines, more, `- textbox ${JSON.stringify(name)} [ref=e99]`]
    .filter(Boolean)
    .join("\n");
  const seen = elementsOf(tree).get("e99");
  assert.ok(seen);
  return isPersonsField({ ...seen, tag: "input" });
};

const ENGLISH = ["First name", "Last name", "Address line", "City", "Country"];
const DUTCH = ["Voornaam", "Achternaam", "Adres", "Woonplaats", "Land"];

void test("Pincode, BI and CI alone are what they are in English only on a form in English", () => {
  for (const name of ["Pincode", "Pincode *", "BI", "CI"]) {
    assert.equal(amongOthers(name, ENGLISH), false, name);
    assert.equal(amongOthers(name, DUTCH), true, name);
    assert.equal(amongOthers(name, []), true, name);
    assert.equal(amongOthers(name, ["First name", "City"]), true, name);
    assert.equal(amongOthers(name, [...ENGLISH.slice(0, 3), ...DUTCH.slice(0, 2)]), true, name);
    assert.equal(amongOthers(name, ENGLISH, "- text: Vul hier je geheime code in"), true, name);
  }
  // Those that are an identity number in English forms too, or a secret.
  for (const name of ["PIN", "BSN", "NIS", "NIE", "PAN", "RUT", "CNP", "Your pincode for the card"])
    assert.equal(amongOthers(name, ENGLISH), true, name);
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

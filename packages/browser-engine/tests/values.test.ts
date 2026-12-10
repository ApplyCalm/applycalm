// Which values of a read the person's fields hide (README; ARCHITECTURE §4.4). Which field is the
// person's is the guard's to say, in tests/guard, and a read of a real tab is in
// apps/desktop/tests/e2e/fill-person-fields.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { linkRefsOf } from "../src/links.ts";
import { fieldsOf, hiddenIn } from "../src/values.ts";

// A made-up read of a form the person has filled, as Playwright writes it.
const FILLED = [
  "- generic [ref=e1]:",
  '  - textbox "First name" [ref=e2]: Rana',
  '  - group "Date of birth" [ref=e3]:',
  '    - spinbutton "Year" [ref=e4]: "1990"',
  '    - combobox "Day" [ref=e5]:',
  '      - option "Day"',
  '      - option "14" [selected]',
  '  - textbox "Secret" [ref=e6]: lantern91',
  '  - group "Passport" [ref=e7]:',
  '    - textbox "Number" [ref=e8]:',
  "      - /placeholder: A1234567",
  "      - text: K7731905",
  "  - 'textbox \"Card: number\" [ref=e9]': 4111 1111 1111 1111",
  "  - 'checkbox \"Passport: held\" [checked] [ref=e10]'",
  '  - textbox "City" [ref=e11]',
  '  - link "Help" [ref=e12]:',
  "    - /url: /help",
].join("\n");

const refsOf = (tree: string) => fieldsOf(tree).map((field) => field.ref);

void test("each field that holds a value or a choice is found, and an empty one is not", () => {
  assert.deepEqual(refsOf(FILLED), ["e2", "e4", "e5", "e6", "e8", "e9", "e10"]);
});

void test("a field of the person's shows [hidden] for its value and no choice, and keeps the rest", () => {
  const theirs = fieldsOf(FILLED).filter((field) => field.ref !== "e2");
  const hidden = hiddenIn(FILLED, theirs);
  assert.equal(
    hidden,
    [
      "- generic [ref=e1]:",
      '  - textbox "First name" [ref=e2]: Rana',
      '  - group "Date of birth" [ref=e3]:',
      '    - spinbutton "Year" [ref=e4]: [hidden]',
      '    - combobox "Day" [ref=e5]:',
      '      - option "Day"',
      '      - option "14"',
      '  - textbox "Secret" [ref=e6]: [hidden]',
      '  - group "Passport" [ref=e7]:',
      '    - textbox "Number" [ref=e8]:',
      "      - /placeholder: A1234567",
      "      - text: [hidden]",
      "  - 'textbox \"Card: number\" [ref=e9]': [hidden]",
      "  - 'checkbox \"Passport: held\" [ref=e10]'",
      '  - textbox "City" [ref=e11]',
      '  - link "Help" [ref=e12]:',
      "    - /url: /help",
    ].join("\n"),
  );
  // The agent acts on the same elements, by the same names, and opens the same links.
  assert.deepEqual(elementsOf(hidden), elementsOf(FILLED));
  assert.deepEqual(linkRefsOf(hidden), linkRefsOf(FILLED));
});

void test("a choice inside a field follows it, and an empty value, a clear box or no choice holds nothing", () => {
  const tree = [
    '- textbox "Notes" [ref=e1]:',
    "  - /placeholder: Anything else",
    '  - text: ""',
    '- checkbox "Agree" [ref=e2]',
    '- listbox "Days" [ref=e3]:',
    '  - option "Mon" [ref=e4]',
    '  - option "Tue" [selected] [ref=e5]',
    '- radio "Yes" [checked] [ref=e6]',
    '- combobox "Month" [ref=e7]:',
    '  - option "Month"',
  ].join("\n");
  assert.deepEqual(refsOf(tree), ["e3", "e6"]);
});

void test("a field that takes a value inside another field is found on its own, as a password in a search box is", () => {
  const tree = [
    '- combobox "Search" [ref=e1]:',
    '  - textbox "Secret" [ref=e2]: lantern91',
    '  - option "Spain" [selected] [ref=e3]',
  ].join("\n");
  assert.deepEqual(refsOf(tree), ["e1", "e2"]);
  const [, secret] = fieldsOf(tree);
  assert.equal(
    hiddenIn(tree, secret === undefined ? [] : [secret]),
    [
      '- combobox "Search" [ref=e1]:',
      '  - textbox "Secret" [ref=e2]: [hidden]',
      '  - option "Spain" [selected] [ref=e3]',
    ].join("\n"),
  );
});

void test("under a field of the person's, a line that names no element shows [hidden] alone", () => {
  const tree = [
    '- textbox "Number" [ref=e1]:',
    "  - text: K7731905",
    '  - text: ""',
    '  - weird "K7731905',
    "  K7731905",
    '- button "Send" [ref=e2]',
  ].join("\n");
  const hidden = hiddenIn(tree, fieldsOf(tree));
  assert.equal(
    hidden,
    [
      '- textbox "Number" [ref=e1]:',
      "  - text: [hidden]",
      '  - text: ""',
      "  - text: [hidden]",
      "  - text: [hidden]",
      '- button "Send" [ref=e2]',
    ].join("\n"),
  );
  assert.deepEqual(elementsOf(hidden), elementsOf(tree));
});

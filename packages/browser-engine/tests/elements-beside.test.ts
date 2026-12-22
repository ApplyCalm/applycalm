// The words beside a field whose own name does not show in them, by which the guard knows what the
// field asks (ARCHITECTURE §4.4). Made-up forms only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";

const besideOf = (lines: readonly string[], ref: string) =>
  elementsOf(lines.join("\n")).get(ref)?.beside;

void test("a field with no name carries the words before it in the nearest block that has any", () => {
  const tree = [
    "- list [ref=e1]:",
    "  - listitem [ref=e2]:",
    "    - generic [ref=e3]:",
    "      - generic [ref=e4]:",
    "        - text: Passport number",
    "        - generic [ref=e5]: ✱",
    "      - textbox [required] [ref=e6]",
    "  - listitem [ref=e7]:",
    "    - generic [ref=e8]: Which team suits you?",
    "    - combobox [ref=e9]:",
    '      - option "Support"',
  ];
  assert.equal(besideOf(tree, "e6"), "Passport number ✱");
  assert.equal(besideOf(tree, "e9"), "Which team suits you?");
});

void test("a field named by its hint alone carries the words beside it too", () => {
  const tree = [
    "- generic [ref=e1]:",
    "  - generic [ref=e2]: Date of birth",
    '  - textbox "Type your response" [ref=e3]',
  ];
  assert.equal(besideOf(tree, "e3"), "Date of birth");
});

void test("a field whose name shows in the words before it carries none, nor does one with no words", () => {
  const tree = [
    "- generic [ref=e1]:",
    "  - paragraph [ref=e4]: We never ask for a password.",
    "  - text: First name",
    "  - generic [ref=e5]: ✱",
    '  - textbox "First name✱" [ref=e2]',
    "- text: Passport number",
    '- textbox "number" [ref=e6]',
    '- textbox "Search" [ref=e3]',
  ];
  assert.equal(besideOf(tree, "e2"), undefined);
  // A name that is only a word of them does not show in them.
  assert.equal(besideOf(tree, "e6"), "Passport number");
  assert.equal(besideOf(["- textbox [ref=e3]"], "e3"), undefined);
});

void test("the words before another field, its value and its options are that field's own", () => {
  const tree = [
    "- generic [ref=e1]:",
    "  - text: Passport number",
    "  - textbox [ref=e2]: K7731905",
    "  - textbox [ref=e3]",
    "  - textbox [ref=e6]:",
    "    - /placeholder: A1234567",
    "    - text: K7731905",
    "  - textbox [ref=e7]",
    "  - text: Team",
    "  - combobox [ref=e4]:",
    '    - option "Support" [selected]',
    "  - textbox [ref=e5]",
  ];
  assert.equal(besideOf(tree, "e2"), "Passport number");
  assert.equal(besideOf(tree, "e3"), undefined);
  assert.equal(besideOf(tree, "e7"), undefined);
  assert.equal(besideOf(tree, "e4"), "Team");
  assert.equal(besideOf(tree, "e5"), undefined);
});

void test("a heading, a table's cell and a button between the words and the field are read past", () => {
  const tree = [
    '- heading "Passport number" [level=3] [ref=e1]',
    '- button "What is this?" [ref=e2]',
    "- textbox [ref=e3]",
    '- row "Date of birth" [ref=e4]:',
    '  - cell "Date of birth" [ref=e5]',
    "  - cell [ref=e6]:",
    "    - textbox [ref=e7]",
  ];
  assert.equal(besideOf(tree, "e3"), "Passport number");
  assert.equal(besideOf(tree, "e7"), "Date of birth");
});

/** A list named `first`, then an email in a block of its own, under words of the page. */
const form = (first: string) => [
  "- text: Bank account",
  "- generic [ref=e1]:",
  "  - generic [ref=e2]:",
  `    - combobox ${first}[ref=e3]:`,
  '      - option "Leeds"',
  "  - generic [ref=e4]:",
  "    - text: Email",
  '    - textbox "Email" [ref=e5]',
];

void test("a named field reads no words from a block it shares with another field, and one with no name does", () => {
  assert.equal(besideOf(form('"Office" '), "e3"), undefined);
  assert.equal(besideOf(form(""), "e3"), "Bank account");
  const alone = [
    "- listitem [ref=e1]:",
    "  - generic [ref=e2]: Date of birth",
    "  - generic [ref=e3]:",
    '    - textbox "DD/MM/YYYY" [ref=e4]',
    "- listitem [ref=e5]:",
    '  - textbox "Email" [ref=e6]',
  ];
  assert.equal(besideOf(alone, "e4"), "Date of birth");
});

void test("words after the field before, in a block of its own, are that field's", () => {
  const tree = [
    "- generic [ref=e1]:",
    "  - generic [ref=e2]:",
    '    - combobox "Pay" [ref=e3]',
    "    - text: Bank account",
    "  - textbox [ref=e4]",
    "  - text: Bank account",
    "  - textbox [ref=e5]",
  ];
  assert.equal(besideOf(tree, "e4"), undefined);
  assert.equal(besideOf(tree, "e5"), "Bank account");
});

// Which values of a read the person's fields hide (README; ARCHITECTURE §4.4). Which field is the
// person's is the guard's to say, in tests/guard, and a read of a real tab is in
// apps/desktop/tests/e2e/fill-person-fields.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { linkRefsOf } from "../src/links.ts";
import { fieldsOf, fromRead, hiddenIn, keyOf, possibleInputsOf } from "../src/values.ts";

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

/** A made-up read whose names hold what the person put in their fields, as a label around them does. */
const born = (day: string, month: string, secret: string, card: string) =>
  [
    `- group "Born ${day} ${month}, so check" [ref=e1]:`,
    `  - combobox "Day ${day} ${month}" [ref=e2]:`,
    `    - option "1"${day === "1" ? " [selected]" : ""}`,
    `    - option "14"${day === "14" ? " [selected]" : ""}`,
    `  - textbox "Month" [ref=e3]: ${month}`,
    `  - textbox "Secret ${secret}" [ref=e4]: ${secret}`,
    `  - 'textbox "Card: ${card}" [ref=e5]': ${card}`,
    '  - textbox "City" [ref=e6]: Leeds',
  ].join("\n");
/** `tree` with every field but the city the person's. */
const bornHidden = (tree: string) =>
  hiddenIn(
    tree,
    fieldsOf(tree).filter((field) => field.ref !== "e6"),
  );

void test("a name that holds what the person put in a field ends in [hidden] where it starts, so two values read the same", () => {
  const hidden = [
    '- group "Born [hidden]" [ref=e1]:',
    '  - combobox "Day [hidden]" [ref=e2]:',
    '    - option "1"',
    '    - option "14"',
    '  - textbox "Month" [ref=e3]: [hidden]',
    '  - textbox "Secret [hidden]" [ref=e4]: [hidden]',
    "  - 'textbox \"Card: [hidden]\" [ref=e5]': [hidden]",
    '  - textbox "City" [ref=e6]: Leeds',
  ].join("\n");
  assert.equal(bornHidden(born("1", "May", "lantern91", "4111 1111 1111 1111")), hidden);
  assert.equal(bornHidden(born("14", "June", "paper 27 lane", "5500 0000 0000 0004")), hidden);
});

void test("a value inside a longer word or number in a name is no value of the person's", () => {
  const tree = [
    '- group "Form 140, Day 14 of 2014" [ref=e1]:',
    '  - spinbutton "Day" [ref=e2]: "14"',
  ].join("\n");
  assert.equal(
    hiddenIn(tree, fieldsOf(tree)),
    ['- group "Form 140, Day [hidden]" [ref=e1]:', '  - spinbutton "Day" [ref=e2]: [hidden]'].join(
      "\n",
    ),
  );
});

void test('a list\'s chosen option that reads as the list\'s own name, as a first option "Day" in a list named "Day", is no word of the person\'s', () => {
  const tree = [
    '- group "Date of birth" [ref=e1]:',
    '  - combobox "Day" [ref=e2]:',
    '    - option "Day" [selected]',
    '    - option "14"',
  ].join("\n");
  assert.equal(
    hiddenIn(tree, fieldsOf(tree)),
    [
      '- group "Date of birth" [ref=e1]:',
      '  - combobox "Day" [ref=e2]:',
      '    - option "Day"',
      '    - option "14"',
    ].join("\n"),
  );
  // A value of the person's in another field that reads the same still ends the name.
  const typed = `${tree}\n- textbox "Code" [ref=e3]: Day`;
  assert.equal(
    hiddenIn(typed, fieldsOf(typed)),
    [
      '- group "Date of birth" [ref=e1]:',
      '  - combobox "[hidden]" [ref=e2]:',
      '    - option "Day"',
      '    - option "14"',
      '- textbox "Code" [ref=e3]: [hidden]',
    ].join("\n"),
  );
});

void test("a calendar's day, a tab, a row, a tree's item or a toggle button is a field while it is marked chosen", () => {
  const tree = [
    '- grid "Date of birth" [ref=e1]:',
    '  - row "13 14" [ref=e2]:',
    '    - gridcell "13" [ref=e3]',
    '    - gridcell "14" [selected] [ref=e4]',
    '- group "Bank" [ref=e5]:',
    '  - button "Chase" [pressed] [ref=e6]',
    '  - button "Barclays" [ref=e7]',
    '  - tab "Savings" [selected] [ref=e8]',
    '  - treeitem "Current" [checked] [ref=e9]',
    '  - row "Joint" [selected] [ref=e10]:',
    '    - gridcell "Joint" [selected] [ref=e11]',
    '- listbox "Month" [ref=e12]:',
    '  - option "March" [ref=e13]',
    '  - option "April" [active] [ref=e14]',
    '- radio "Monthly" [active] [ref=e15]',
    '- textbox "Card" [active] [ref=e16]: "4111"',
    '- button "Send" [active] [ref=e17]',
  ].join("\n");
  assert.deepEqual(refsOf(tree), ["e4", "e6", "e8", "e9", "e10", "e11", "e12", "e15", "e16"]);
  assert.equal(
    hiddenIn(tree, fieldsOf(tree)),
    [
      '- grid "Date of birth" [ref=e1]:',
      '  - row "13 14" [ref=e2]:',
      '    - gridcell "13" [ref=e3]',
      '    - gridcell "14" [ref=e4]',
      '- group "Bank" [ref=e5]:',
      '  - button "Chase" [ref=e6]',
      '  - button "Barclays" [ref=e7]',
      '  - tab "Savings" [ref=e8]',
      '  - treeitem "Current" [ref=e9]',
      '  - row "Joint" [ref=e10]:',
      '    - gridcell "Joint" [ref=e11]',
      '- listbox "Month" [ref=e12]:',
      '  - option "March" [ref=e13]',
      '  - option "April" [ref=e14]',
      '- radio "Monthly" [ref=e15]',
      '- textbox "Card" [active] [ref=e16]: [hidden]',
      '- button "Send" [active] [ref=e17]',
    ].join("\n"),
  );
});

void test("a choice keeps the text under it, so no gap among the choices tells the one chosen", () => {
  const tree = [
    '- radiogroup "Bank" [ref=e1]:',
    '  - radio "Chase" [checked] [ref=e2]:',
    "    - text: Chase Bank",
    '  - radio "Barclays" [ref=e3]:',
    "    - text: Barclays Bank",
  ].join("\n");
  assert.equal(hiddenIn(tree, fieldsOf(tree)), tree.replace(" [checked]", ""));
});

const born1990 = {
  role: "option",
  name: "1990",
  groups: ["Details", "Date of birth"],
  inList: true,
};

void test("a choice or a chosen option whose words hold an odd character is theirs in the read alone (Question 74)", () => {
  const tree = [
    '- radio "Ye١s" [checked]',
    '- radio "Monthly" [checked]',
    '- combobox "Notice" [ref=e1]:',
    '  - option "One\u200Cmonth" [selected]',
    '- combobox "Start" [ref=e2]:',
    '  - option "One month" [selected]',
  ].join("\n");
  assert.deepEqual(
    fieldsOf(tree).map((field) => fromRead(field, new Map())),
    [true, true, { ask: "e1", theirs: true }, { ask: "e2" }],
  );
});

void test("a choice the read gives no ref is theirs in the read alone, whatever its words, as an odd character the read cleans from a group's name may hide (the owner, 2026-12-15)", () => {
  const tree = [
    '- group "Ba nk":',
    '  - radio "Chase" [checked]',
    '  - radio "Barclays"',
    '- combobox "Notice":',
    '  - option "One month" [selected]',
    '- checkbox "Mornings" [checked]',
  ].join("\n");
  const fields = fieldsOf(tree);
  assert.ok(fields.every((field) => fromRead(field, new Map()) === true));
  assert.doesNotMatch(hiddenIn(tree, fields), /\[(checked|selected)\]/);
});

void test("the read alone tells a field theirs by a ref found theirs, and one by a choice of theirs chosen inside or as a list with no name, whose element the page is still asked about", () => {
  const tree = [
    '- combobox "Details" [ref=e1]:',
    '  - group "Date of birth" [ref=e2]:',
    '    - option "1989"',
    '    - option "1990" [selected]',
    "- listbox [ref=e3]:",
    '  - option "April" [selected] [ref=e4]',
    '- textbox "Notes" [ref=e5]: Pending',
    "- generic:",
    '  - textbox "Secret": lantern91',
    '- group "Bank":',
    '  - radio "Chase" [checked]',
    '- radio "Monthly" [checked]',
  ].join("\n");
  const fields = fieldsOf(tree);
  assert.deepEqual(
    fields.map(({ ref, seen, holds, choices }) => ({ ref, name: seen.name, holds, choices })),
    [
      {
        ref: "e1",
        name: "Details",
        holds: "value",
        choices: [born1990],
      },
      {
        ref: "e3",
        name: "",
        holds: "value",
        choices: [{ role: "option", name: "April", inList: true }],
      },
      { ref: "e5", name: "Notes", holds: "value", choices: [] },
      { ref: undefined, name: "Secret", holds: "value", choices: [] },
      { ref: undefined, name: "Chase", holds: "choice", choices: [] },
      { ref: undefined, name: "Monthly", holds: "choice", choices: [] },
    ],
  );
  const found = new Map([["e5", keyOf({ role: "textbox", name: "Notes" })]]);
  assert.deepEqual(
    fields.map((field) => fromRead(field, found)),
    [{ ask: "e1", theirs: true }, { ask: "e3", theirs: true }, true, true, true, true],
  );
  const notes = fields.find((field) => field.ref === "e5");
  assert.ok(notes !== undefined);
  assert.deepEqual(fromRead({ ...notes, ref: "e6" }, found), { ask: "e6" });
});

void test("a line in a role the page gives an input that shows a text and holds nothing may be that input", () => {
  const tree = [
    "- generic [ref=e1]: lantern91",
    "- paragraph [ref=e2]: Every field here is needed.",
    "- generic [ref=e3]:",
    "  - text: Help",
    '- textbox "Name" [ref=e4]: Rana',
    "- generic: no ref",
    '- button "Date of birth" [ref=e5]: 14/05/1990',
    '- checkbox "Held" [ref=e6]: "yes"',
    '- paragraph [ref=e7]: ""',
  ].join("\n");
  // The page gives its inputs no role of a paragraph, so no paragraph is one.
  const roles = new Set(["generic", "button", "checkbox", "textbox"]);
  assert.deepEqual(
    possibleInputsOf(tree, roles, new Map()).map(({ ref, holds, asInput }) => ({
      ref,
      holds,
      asInput,
    })),
    ["e1", "e5", "e6"].map((ref) => ({ ref, holds: "value", asInput: true })),
  );
});

void test("a line found the person's field before stays a field while its ref names the same role and name, whatever role the page gives its inputs now", () => {
  // A password field read as a group, which the page then turned into a button.
  const tree = ['- group "Code word" [ref=e8]: maple-204', '- group "Notes" [ref=e9]: Leeds'].join(
    "\n",
  );
  const found = new Map([
    ["e8", keyOf({ role: "group", name: "Code word" })],
    ["e9", keyOf({ role: "group", name: "Other" })],
  ]);
  assert.deepEqual(
    possibleInputsOf(tree, new Set(), found).map(({ ref }) => ref),
    ["e8"],
  );
});

void test("a choice inside a text box is a field of its own, which the page is asked about by its ref or is theirs with none, as only a list's options are its choices (Question 74)", () => {
  const tree = [
    '- textbox "Details" [ref=e1]:',
    '  - checkbox "Bank ing" [checked] [ref=e2]',
    '  - checkbox "Sav ings" [checked]',
  ].join("\n");
  const fields = fieldsOf(tree);
  assert.deepEqual(
    fields.map((field) => [field.seen.role, fromRead(field, new Map())]),
    [
      ["textbox", { ask: "e1" }],
      ["checkbox", { ask: "e2" }],
      ["checkbox", true],
    ],
  );
});

void test("a choice whose nearest field is a text box inside a list is a field of its own, as only the options a list holds nearest are its choices (Questions 90 and 91)", () => {
  const tree = [
    '- combobox "Place" [ref=e1]:',
    '  - textbox "Area" [ref=e2]:',
    '    - checkbox "Local" [checked]',
    '  - listbox "Kind" [ref=e3]:',
    '    - option "Town" [selected]',
  ].join("\n");
  const fields = fieldsOf(tree);
  assert.deepEqual(
    fields.map((field) => [field.seen.role, fromRead(field, new Map())]),
    [
      ["combobox", { ask: "e1" }],
      ["textbox", { ask: "e2" }],
      ["checkbox", true],
      ["listbox", { ask: "e3" }],
    ],
  );
});

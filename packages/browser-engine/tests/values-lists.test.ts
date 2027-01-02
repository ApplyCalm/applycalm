// Which values of a read the person's fields hide when a choice sits inside another, a list shows no
// choice yet or a name is all a field's value (README; ARCHITECTURE §4.4). The rest of values.ts is
// tested in values.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fieldsOf,
  fromRead,
  hiddenIn,
  keyOf,
  turnedOf,
  valueNamesOf,
  withHolders,
  withoutTexts,
} from "../src/values.ts";

const refsOf = (tree: string) => fieldsOf(tree).map((field) => field.ref);

void test("a choice inside a row, a cell, a tab or a button marked chosen is a field of its own", () => {
  const tree = [
    '- grid "Application" [ref=e1]:',
    '  - row "Section 1" [active] [ref=e2]:',
    '    - gridcell "Bank" [ref=e3]:',
    '      - radio "Chase" [checked] [ref=e4]',
    '      - radio "Barclays" [ref=e5]',
    '- grid "Date of birth" [ref=e6]:',
    '  - row "Week 3" [selected] [ref=e7]:',
    '    - gridcell "14" [selected] [ref=e8]',
  ].join("\n");
  assert.deepEqual(refsOf(tree), ["e2", "e4", "e7", "e8"]);
  // The radio and the day are the person's, and the rows around them are not.
  const theirs = fieldsOf(tree).filter((field) => field.ref === "e4" || field.ref === "e8");
  assert.equal(
    hiddenIn(tree, theirs),
    tree.replace(" [checked]", "").replace('gridcell "14" [selected]', 'gridcell "14"'),
  );
});

void test("only a chosen choice inside a field tells whose the field is, and a chosen one of theirs still does", () => {
  const tree = [
    '- combobox "Document to upload" [ref=e1]:',
    '  - option "Resume" [selected]',
    '  - option "Passport number"',
    '- combobox "Search" [ref=e2]:',
    '  - textbox "Query" [ref=e3]: engineer',
    '  - button "Bank" [ref=e4]',
    '- combobox "Document" [ref=e5]:',
    '  - option "Resume"',
    '  - option "Passport number" [selected]',
  ].join("\n");
  const fields = fieldsOf(tree);
  assert.deepEqual(
    fields.map(({ ref, choices }) => ({ ref, choices: choices.map(({ name }) => name) })),
    [
      { ref: "e1", choices: ["Resume"] },
      { ref: "e2", choices: [] },
      { ref: "e3", choices: [] },
      { ref: "e5", choices: ["Passport number"] },
    ],
  );
  assert.deepEqual(
    fields.map((field) => fromRead(field, new Map())),
    [{ ask: "e1" }, { ask: "e2" }, { ask: "e3" }, { ask: "e5", theirs: true }],
  );
});

void test("a list's chosen option that the page says is no choice yet cuts no name, and a real choice in a name still does", () => {
  const tree = [
    '- group "Date of Birth" [ref=e1]:',
    '  - combobox "Day *" [ref=e2]:',
    '    - option "Day" [selected]',
    '    - option "14"',
    '  - combobox "Birth Month" [ref=e3]:',
    '    - option "Month" [selected]',
    '    - option "May"',
    '- group "Bank Account" [ref=e4]:',
    '  - combobox "Select Bank" [ref=e5]:',
    '    - option "Bank" [selected]',
    '    - option "Chase"',
  ].join("\n");
  const unchosen = new Map([
    ["e2", new Set(["Day"])],
    ["e3", new Set(["Month"])],
    ["e5", new Set(["Bank"])],
  ]);
  assert.equal(hiddenIn(tree, fieldsOf(tree), unchosen), tree.replaceAll(" [selected]", ""));
  // A label around the list names it with the option chosen in it.
  const chosen = [
    '- combobox "Day 14" [ref=e2]:',
    '  - option "Day"',
    '  - option "14" [selected]',
  ].join("\n");
  assert.equal(
    hiddenIn(chosen, fieldsOf(chosen), new Map([["e2", new Set(["Day"])]])),
    ['- combobox "Day [hidden]" [ref=e2]:', '  - option "Day"', '  - option "14"'].join("\n"),
  );
});

void test("a list's word for no choice yet is no word for another list's choice", () => {
  const tree = [
    '- combobox "Primary bank" [ref=e1]:',
    '  - option "Cedar Trust" [selected]',
    '  - option "Aspen Bank"',
    '- combobox "Bank name Cedar Trust" [ref=e2]:',
    '  - option "Choose a bank"',
    '  - option "Cedar Trust" [selected]',
  ].join("\n");
  assert.equal(
    hiddenIn(tree, fieldsOf(tree), new Map([["e1", new Set(["Cedar Trust"])]])),
    tree.replaceAll(" [selected]", "").replace("Bank name Cedar Trust", "Bank name [hidden]"),
  );
});

void test("a field that may be named by its value is asked about: an empty one with a ref in a role that takes a value whatever its name, and another only when a value of the page is its name", () => {
  // The person typed "maple-204" in the field after Playwright read "maple-20" in it.
  const tree = [
    '- group "Sign in maple-20" [ref=e1]:',
    '  - textbox "maple-20" [ref=e2]:',
    "    - /placeholder: Password",
    '  - textbox "City" [ref=e3]',
    '  - textbox "Leeds" [ref=e4]: Leeds',
    '  - meter "copper-58" [ref=e5]',
    '  - meter "Strength" [ref=e6]',
    "  - textbox [ref=e7]",
    '  - textbox "maple-204"',
    '  - textbox "Notes"',
  ].join("\n");
  const fields = valueNamesOf(
    tree,
    new Set(["maple-204", "Leeds", "copper-58"]),
    new Set(["meter"]),
  );
  assert.deepEqual(
    fields.map(({ ref, seen, named }) => ({ ref, name: seen.name, named })),
    [
      { ref: "e2", name: "maple-20", named: true },
      { ref: "e3", name: "City", named: true },
      { ref: "e5", name: "copper-58", named: true },
      { ref: undefined, name: "maple-204", named: true },
    ],
  );
});

void test("a field of the person's named by its value hides its name and reads a hidden value, as a filled one does", () => {
  const tree = [
    '- group "Sign in maple-204" [ref=e1]:',
    '  - textbox "maple-204" [ref=e2]:',
    "    - /placeholder: Password",
    '  - meter "copper-58" [ref=e5]',
    '  - textbox "City" [ref=e3]',
  ].join("\n");
  const fields = valueNamesOf(tree, new Set(["maple-204", "copper-58"]), new Set(["meter"]));
  const theirs = fields.filter(({ ref }) => ref !== "e3");
  assert.equal(
    hiddenIn(tree, theirs),
    [
      '- group "Sign in [hidden]" [ref=e1]:',
      '  - textbox "[hidden]" [ref=e2]:',
      "    - /placeholder: Password",
      "    - text: [hidden]",
      '  - meter "[hidden]" [ref=e5]: [hidden]',
      '  - textbox "City" [ref=e3]',
    ].join("\n"),
  );
});

void test("a text box the page builds reads hidden where the read leaves its text out, and so does a name that may hold a part of it", () => {
  const tree = [
    '- textbox "Passport number PX-5520-17" [ref=e1]',
    '- textbox "Passport number" [ref=e2]:',
    '  - button "Remove PX" [ref=e3]',
    '- textbox "Passport number" [ref=e4]',
    "- textbox [ref=e5]",
    "- textbox [ref=e6]",
  ].join("\n");
  const fields = valueNamesOf(tree, new Set(), new Set(), new Set(["e5"]));
  assert.deepEqual(
    fields.map(({ ref }) => ref),
    ["e1", "e2", "e4", "e5"],
  );
  const theirs = fields.map(({ named: _named, ref, ...box }) => ({
    ...box,
    texts: ["PX-5520-17"],
    // The page named the last but one anew since the read.
    ...(ref === "e4" ? { renamed: true as const } : {}),
  }));
  assert.equal(
    hiddenIn(tree, theirs),
    [
      '- textbox "[hidden]" [ref=e1]: [hidden]',
      '- textbox "Passport number" [ref=e2]:',
      '  - button "[hidden]" [ref=e3]',
      "  - text: [hidden]",
      '- textbox "[hidden]" [ref=e4]: [hidden]',
      "- textbox [ref=e5]: [hidden]",
      "- textbox [ref=e6]",
    ].join("\n"),
  );
});

void test("the choices in a box with text read hidden together where one may hold the text, as one alone would tell it", () => {
  const tree = [
    '- combobox "Bank" [ref=e1]:',
    '  - option "Chase" [ref=e2]',
    '  - option "Barclays" [ref=e3]',
    '- option "Lloyds" [ref=e4]',
  ].join("\n");
  const [bank] = valueNamesOf(tree, new Set(), new Set());
  assert.ok(bank !== undefined);
  const { named: _named, ...box } = bank;
  const read = (own: string) => hiddenIn(tree, [{ ...box, texts: [own] }]).split("\n");
  assert.deepEqual(read("Chas"), [
    '- combobox "Bank" [ref=e1]:',
    '  - option "[hidden]" [ref=e2]',
    '  - option "[hidden]" [ref=e3]',
    "  - text: [hidden]",
    '- option "Lloyds" [ref=e4]',
  ]);
  assert.deepEqual(read("Mill").slice(0, 3), tree.split("\n").slice(0, 3));
});

void test("a box found the person's is hidden with all in it in a role that takes no value", () => {
  const tree = [
    '- note "Mill" [ref=e1]:',
    "  - text: Mill Lane",
    '- note "Mill" [ref=e2]: Mill',
  ].join("\n");
  const turned = turnedOf(tree, new Set(["e1"])).map((box) => ({ ...box, texts: ["Mill Lane"] }));
  assert.equal(
    hiddenIn(tree, turned),
    ['- note "[hidden]" [ref=e1]:', "  - text: [hidden]", '- note "Mill" [ref=e2]: Mill'].join(
      "\n",
    ),
  );
});

void test("the text of a box that no ref names any more is hidden in any line that shows it", () => {
  const tree = [
    "- generic [ref=e1]: Driving licence number DL-7710-52",
    '- text: "Number: DL-7710-52"',
    '- heading "DL 7710 52" [level=2] [ref=e2]',
    "- text: Number 7710",
  ].join("\n");
  assert.equal(withoutTexts(tree, []), tree);
  assert.equal(
    withoutTexts(tree, ["DL-7710-52"]),
    [
      "- generic [ref=e1]: [hidden]",
      "- text: [hidden]",
      '- heading "[hidden]" [level=2] [ref=e2]',
      "- text: Number 7710",
    ].join("\n"),
  );
  // A short text stands in no role, no attribute and no escape a read writes.
  const plain = [
    '- heading "City" [level=2] [ref=e3]',
    '- textbox "Say \\"no\\"" [active] [ref=e1]:',
    "  - /placeholder: 2 e",
    '- text: "Mill: 7"',
  ].join("\n");
  for (const own of ["e", "2", "3", "ref", "text"]) assert.equal(withoutTexts(plain, [own]), plain);
  assert.equal(withoutTexts('- text: "a\\x62c: 1"', ["abc"]), "- text: [hidden]");
});

void test("a ref found theirs counts while it names an element of the same role and name, as Playwright keeps a ref", () => {
  const [secret] = fieldsOf('- textbox "Secret" [ref=e6]: lantern91');
  assert.ok(secret !== undefined);
  const found = new Map([["e6", keyOf(secret.seen)]]);
  assert.equal(fromRead(secret, found), true);
  // A read after Playwright counted its refs again gives e6 to another field.
  const [town] = fieldsOf('- textbox "Town" [ref=e6]: Leeds');
  assert.ok(town !== undefined);
  assert.deepEqual(fromRead(town, found), { ask: "e6" });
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

void test("a choice inside a frame inside a list is a field of its own, as the list's page holds none of the frame's options (Questions 90 and 91)", () => {
  const tree = [
    '- combobox "Details" [ref=e1]:',
    "  - iframe [ref=e2]:",
    '    - radio "Chase" [checked]',
  ].join("\n");
  assert.deepEqual(
    fieldsOf(tree).map((field) => [field.seen.role, fromRead(field, new Map())]),
    [
      ["combobox", { ask: "e1" }],
      ["radio", true],
    ],
  );
});

void test("a field that takes a value around a choice of the person's is theirs too, as its value may tell that choice (Question 74)", () => {
  const tree = [
    '- textbox "Extras" [ref=e1]:',
    '  - checkbox "Sav ings" [checked]',
    "  - paragraph: Ref 2468",
    '- textbox "Notes" [ref=e2]: Plain',
  ].join("\n");
  const fields = fieldsOf(tree);
  const theirs = fields.filter((field) => fromRead(field, new Map()) === true);
  const hidden = hiddenIn(tree, withHolders(fields, theirs));
  assert.doesNotMatch(hidden, /Ref 2468/);
  assert.match(hidden, /textbox "Notes" \[ref=e2\]: Plain/);
});

void test("a list whose answer may be a name inside it is a field, and that name is hidden where the page says it is one", () => {
  const tree = [
    '- group "Year of birth 1990" [ref=e1]:',
    "  - combobox [ref=e2]:",
    '    - textbox "1990" [ref=e3]',
    '    - button "Remove 1990" [ref=e4]',
    "  - combobox [ref=e5]:",
    '    - textbox "Select..." [ref=e6]',
  ].join("\n");
  const fields = fieldsOf(tree);
  assert.deepEqual(
    fields.map(({ ref }) => ref),
    ["e2"],
  );
  assert.equal(
    hiddenIn(tree, fields, new Map(), new Set([2])),
    tree.replaceAll("1990", "[hidden]"),
  );
  // An input in a list is named by what it asks.
  assert.equal(hiddenIn(tree, fields), tree);
});

void test("what stands in an option keeps its name, so none tells the option chosen", () => {
  const tree = [
    '- combobox "Bank" [ref=e1]:',
    '  - option "Cedar Trust" [selected]:',
    '    - img "Cedar Trust"',
    '  - option "Mill Trust":',
    '    - img "Mill Trust"',
  ].join("\n");
  assert.equal(hiddenIn(tree, fieldsOf(tree)), tree.replace(" [selected]", ""));
});

void test("a part named as its list is hides with the list's name and stays with its question", () => {
  const tree = ['- combobox "May" [ref=e1]:', '  - img "May" [ref=e2]'].join("\n");
  const [list] = fieldsOf(tree);
  assert.ok(list !== undefined);
  assert.equal(hiddenIn(tree, [list], new Map(), new Set([1])), tree);
  assert.equal(
    hiddenIn(tree, [{ ...list, named: true }], new Map(), new Set([1])),
    ['- combobox "[hidden]" [ref=e1]:', '  - img "[hidden]" [ref=e2]', "  - text: [hidden]"].join(
      "\n",
    ),
  );
});

void test("a list may be named by its answer beside another text, and one with no ref is when something else asks the person", () => {
  const tree = [
    "- text: Year of birth",
    '- combobox "1990" [ref=e1]:',
    '  - button "Clear" [ref=e2]: ×',
    "- text: Month of birth",
    '- combobox "May"',
    '- group "Date of birth" [ref=e3]:',
    '  - combobox "June"',
    '  - combobox "Day"',
    // Playwright quotes a key that holds a colon and a space.
    "- 'combobox \"Bank name: Mill Trust\"'",
    "- text: Trade",
    '- combobox "Oak doors"',
    '- combobox "Country" [ref=e4]:',
    '  - option "Leeds" [selected]',
  ].join("\n");
  const fields = valueNamesOf(tree, new Set(), new Set());
  assert.deepEqual(
    fields.map(({ ref, seen, shows }) => [ref, seen.name, shows]),
    [
      ["e1", "1990", true],
      [undefined, "May", undefined],
      [undefined, "June", undefined],
      [undefined, "Bank name: Mill Trust", undefined],
    ],
  );
  assert.equal(
    hiddenIn(tree, fields),
    tree
      .replace('"1990"', '"[hidden]"')
      .replace("×", "[hidden]")
      .replace('"May"', '"[hidden]": [hidden]')
      .replace('"June"', '"[hidden]": [hidden]')
      .replace('"Bank name: Mill Trust"\'', '"[hidden]"\': [hidden]'),
  );
});

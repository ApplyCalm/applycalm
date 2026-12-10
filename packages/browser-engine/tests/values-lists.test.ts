// Which values of a read the person's fields hide when a choice sits inside another, a list shows no
// choice yet or a name is all a field's value (README; ARCHITECTURE §4.4). The rest of values.ts is
// tested in values.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fieldsOf, fromRead, hiddenIn, keyOf, valueNamesOf } from "../src/values.ts";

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
    [{ ask: "e1" }, { ask: "e2" }, { ask: "e3" }, true],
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
  const unchosen = new Set(["Day", "Month", "Bank"]);
  assert.equal(hiddenIn(tree, fieldsOf(tree), unchosen), tree.replaceAll(" [selected]", ""));
  // A label around the list names it with the option chosen in it.
  const chosen = [
    '- combobox "Day 14" [ref=e2]:',
    '  - option "Day"',
    '  - option "14" [selected]',
  ].join("\n");
  assert.equal(
    hiddenIn(chosen, fieldsOf(chosen), new Set(["Day"])),
    ['- combobox "Day [hidden]" [ref=e2]:', '  - option "Day"', '  - option "14"'].join("\n"),
  );
});

void test("a field whose name is all its value, as a label that holds only it and names it gives, hides its name", () => {
  const tree = [
    '- group "Sign in maple-204" [ref=e1]:',
    '  - textbox "maple-204" [ref=e2]:',
    "    - /placeholder: Password",
    '  - textbox "City" [ref=e3]',
    '  - textbox "Leeds" [ref=e4]: Leeds',
    '  - textbox "Rana" [ref=e5]',
  ].join("\n");
  const fields = valueNamesOf(tree, new Set(["maple-204", "Leeds"]));
  assert.deepEqual(
    fields.map(({ ref }) => ref),
    ["e2"],
  );
  assert.equal(
    hiddenIn(tree, fields),
    [
      '- group "Sign in [hidden]" [ref=e1]:',
      '  - textbox "[hidden]" [ref=e2]:',
      "    - /placeholder: Password",
      '  - textbox "City" [ref=e3]',
      '  - textbox "Leeds" [ref=e4]: Leeds',
      '  - textbox "Rana" [ref=e5]',
    ].join("\n"),
  );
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

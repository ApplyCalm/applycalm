import assert from "node:assert/strict";
import { test } from "node:test";
import { placeOf } from "../../src/main/filled-place.ts";

// A read of a made-up form (AGENTS.md, rule 8), as Playwright writes it: two schools of one name,
// and two questions each with its own Yes.
const TREE = [
  `- group "Education":`,
  `  - combobox "School" [ref=e3]`,
  `  - combobox "School" [ref=e5]`,
  `- radiogroup "Do you need a visa to work in the UK? *":`,
  `  - radio "Yes" [ref=e7]`,
  `  - radio "No" [ref=e8]`,
  `- radiogroup "Are you over 18?":`,
  `  - radio "Yes" [ref=e9]`,
  `- textbox "Email" [ref=e11]`,
].join("\n");

// Found by the gap review of 2026-12-13 (finding 16): fields of one name were one field on the
// ready card, so a second school, or a Yes in another question, went uncounted.
void test("a field acted on is kept by its name, the groups around it, and the fields of its kind before it", () => {
  assert.deepEqual(placeOf(TREE, "e3"), { field: "School", groups: ["Education"] });
  assert.deepEqual(placeOf(TREE, "e5"), { field: "School", groups: ["Education"], nth: 1 });
  assert.deepEqual(placeOf(TREE, "e7"), {
    field: "Yes",
    groups: ["Do you need a visa to work in the UK? *"],
  });
  assert.deepEqual(placeOf(TREE, "e9"), { field: "Yes", groups: ["Are you over 18?"] });
  assert.deepEqual(placeOf(TREE, "e11"), { field: "Email" });
});

// Found by the council on #214: the card tells fields apart by their names and groups alone, so
// a list and a box of one name must not both be the first of their kind.
void test("fields of one name and groups are counted apart whatever their roles", () => {
  const tree = [
    `- group "Education":`,
    `  - textbox "School" [ref=e3]`,
    `  - combobox "School" [ref=e4]`,
  ].join("\n");
  assert.deepEqual(placeOf(tree, "e3"), { field: "School", groups: ["Education"] });
  assert.deepEqual(placeOf(tree, "e4"), { field: "School", groups: ["Education"], nth: 1 });
});

void test("a ref the read does not show names a field with no name", () => {
  assert.deepEqual(placeOf(TREE, "e40"), { field: "" });
  assert.deepEqual(placeOf("", "e3"), { field: "" });
});

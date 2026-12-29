// Which names inside a list the page draws may be the answer picked in it (answers-inside.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { answersInside } from "../src/answers-inside.ts";

const namesOf = (lines: readonly string[]) => [...answersInside(lines.join("\n")).values()];

void test("a name inside a list may be its answer, in any part that is no option", () => {
  assert.deepEqual(
    namesOf([
      '- textbox "Outside" [ref=e1]',
      "- combobox [ref=e2]:",
      '  - textbox "1990" [ref=e3]',
      "  - list [ref=e4]:",
      '    - listitem "Orchard Savings" [ref=e5]:',
      '      - button "Remove Orchard Savings" [ref=e6]: ×',
      '- listbox "Town" [ref=e7]:',
      '  - img "Leeds" [ref=e8]',
      '- textbox "Below" [ref=e9]',
    ]),
    ["1990", "Orchard Savings", "Remove Orchard Savings", "Leeds"],
  );
});

void test("what a list asks, how to choose in it, a sign, its options and their groups are no answer", () => {
  assert.deepEqual(
    namesOf([
      '- combobox "Bank branch" [ref=e1]:',
      '  - textbox "Bank branch" [ref=e2]',
      '  - textbox "Select..." [ref=e3]',
      '  - textbox "Year of birth" [ref=e4]',
      '  - button "×" [ref=e5]',
      '  - listbox "Branches" [ref=e6]:',
      '    - group "Africa" [ref=e7]:',
      '      - option "Cairo" [ref=e8]:',
      '        - img "Egypt" [ref=e9]',
    ]),
    [],
  );
});

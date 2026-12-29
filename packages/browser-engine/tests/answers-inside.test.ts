// Which names inside a list the page draws may be the answer picked in it (answers-inside.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { answersInside } from "../src/answers-inside.ts";

const namesOf = (lines: readonly string[]) =>
  answersInside(lines.join("\n")).map(({ list, seen }) => [list, seen.name]);

void test("a name inside a closed list may be its answer, also where the list has the same name", () => {
  assert.deepEqual(
    namesOf([
      '- textbox "Outside" [ref=e1]',
      '- combobox "1990" [ref=e2]:',
      '  - textbox "1990" [ref=e3]',
      "- combobox [ref=e4]:",
      "  - list [ref=e5]:",
      '    - listitem "Orchard Savings" [ref=e6]:',
      '      - button "Remove Orchard Savings" [ref=e7]:',
      "        - generic [ref=e10]:",
      '          - img "Cross" [ref=e8]',
      '- textbox "Below" [ref=e9]',
    ]),
    [
      [1, "1990"],
      [3, "Orchard Savings"],
      [3, "Remove Orchard Savings"],
    ],
  );
});

void test("a prompt, a choice, an option, a group and what an open list box holds are no answer", () => {
  assert.deepEqual(
    namesOf([
      "- combobox [ref=e1]:",
      '  - textbox "Select..." [ref=e2]',
      '  - textbox "Year of birth" [ref=e3]',
      '  - checkbox "Python" [ref=e4]',
      '  - group "Banks" [ref=e5]',
      '  - listbox "Branches" [ref=e6]:',
      '    - group "Africa" [ref=e7]:',
      '      - option "Cairo" [ref=e8]:',
      '        - img "Egypt" [ref=e9]',
      "- listbox [ref=e10]:",
      '  - button "Add new school" [ref=e11]',
      '  - checkbox "Java" [ref=e12]',
    ]),
    [],
  );
});

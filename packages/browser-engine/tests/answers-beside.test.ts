// Which words beside a field may be the answer of its list, and which are its label, a hint or a
// prompt (answers-beside.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { answersBeside, repeating, toldIn } from "../src/answers-beside.ts";

const besideIn = (lines: readonly string[]) =>
  answersBeside(lines.join("\n")).map(({ field, answers }) => [
    field.ref,
    ...answers.map(({ words }) => words),
  ]);

void test("the words nearest to a field may be its answer, before it or after it", () => {
  assert.deepEqual(
    besideIn([
      "- generic [ref=e1]:",
      "  - text: Year of birth",
      "  - generic [ref=e2]:",
      '    - generic [ref=e3]: "1977"',
      '    - combobox "Year of birth" [ref=e4]',
      "  - paragraph [ref=e5]: We ask this for your insurance.",
      "- generic [ref=e6]:",
      "  - generic [ref=e7]: Day of birth",
      "  - generic [ref=e8]:",
      '    - combobox "Day of birth" [ref=e9]',
      "    - text: 23rd",
    ]),
    [
      ["e4", "1977"],
      ["e9", "23rd"],
    ],
  );
});

void test("a prompt or a label nearest to a field ends the search, so a hint further out stays", () => {
  assert.deepEqual(
    besideIn([
      "- generic [ref=e1]:",
      "  - generic [ref=e2]:",
      "    - generic [ref=e3]: Select...",
      '    - combobox "Month of birth" [ref=e4]',
      '    - button "Open" [ref=e5]',
      "  - paragraph [ref=e6]: This field is needed.",
      "- generic [ref=e7]:",
      "  - text: Bank name",
      '  - combobox "Bank name" [ref=e8]',
      "- generic [ref=e9]:",
      "  - paragraph [ref=e10]: Year of birth of the applicant",
      '  - generic [ref=e11]: "1968"',
      "  - combobox [ref=e12]",
      "- generic [ref=e13]:",
      "  - paragraph [ref=e14]: Which bank pays you",
      "  - combobox [ref=e15]",
    ]),
    // The page tells whether the button is a chip.
    [
      ["e4", "Open"],
      ["e12", "1968"],
    ],
  );
});

void test("the search ends at another field, and leaves out what stands in a list", () => {
  assert.deepEqual(
    besideIn([
      "- generic [ref=e1]:",
      "  - generic [ref=e2]: Orchard Savings",
      '  - textbox "City" [ref=e3]',
      "  - generic [ref=e4]:",
      '    - combobox "Bank" [ref=e5]',
      '- combobox "Country" [ref=e6]:',
      '  - textbox "Search" [ref=e7]',
      "  - generic [ref=e8]: Leeds",
    ]),
    [],
  );
});

void test("what tells a screen reader the answer is found wherever it stands", () => {
  const told = [
    "- status [ref=e1]: option 1977, selected.",
    "- log [ref=e2]: 19770 results",
    "- generic [ref=e3]:",
    '  - generic [ref=e4]: "1977"',
    '  - combobox "Year of birth" [ref=e5]',
  ].join("\n");
  const [beside] = answersBeside(told);
  assert.deepEqual(
    repeating(toldIn(told), beside?.answers ?? []).map(({ ref }) => ref),
    ["e1"],
  );
});

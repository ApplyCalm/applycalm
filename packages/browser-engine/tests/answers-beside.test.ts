// Which words beside a field may be the answer of its list, and which are its label, a hint or a
// prompt (answers-beside.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { answersBeside, type Beside, repeating, toldIn } from "../src/answers-beside.ts";

const besideIn = (lines: readonly string[]) =>
  answersBeside(lines.join("\n")).map(({ field, answers }) => [
    field.ref,
    ...answers.map(({ words }) => words),
  ]);

const wordsOf = (beside: Beside | undefined) => (beside?.answers ?? []).map(({ words }) => words);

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
    repeating(toldIn(told, new Set()), wordsOf(beside)).map(({ ref }) => ref),
    ["e1"],
  );
});

void test("a message with parts, or that only the page marks as one, is found too, and no option", () => {
  const told = [
    "- log [ref=e1]:",
    "  - generic [ref=e2]: Option 1977, selected.",
    "  - paragraph [ref=e3]: Use the arrows to choose.",
    '- generic [ref=e4]: "1977"',
    '- generic [ref=e5]: "1977"',
    '- listbox "Year" [ref=e6]:',
    '  - option "1977" [ref=e7]:',
    '    - generic [ref=e8]: "1977"',
  ].join("\n");
  const found = (live: readonly string[]) =>
    repeating(toldIn(told, new Set(live)), ["1977"]).map(({ ref }) => ref);
  assert.deepEqual(found([]), ["e2"]);
  assert.deepEqual(found(["1977"]), ["e2", "e4", "e5"]);
});

const says = (words: string, secret: string) => {
  const tree = `- status [ref=e1]: ${JSON.stringify(words)}`;
  return repeating(toldIn(tree, new Set()), [secret]).length === 1;
};

void test("a message repeats an answer in any case, and where its script puts no space", () => {
  assert.equal(says("orchard savings chosen", "Orchard Savings"), true);
  assert.equal(says("1977年を選択しました", "1977"), true);
  assert.equal(says("みずほ銀行を選択しました", "みずほ銀行"), true);
  assert.equal(says("تم اختيار 1977م", "1977"), true);
  assert.equal(says("19770 results", "1977"), false);
  assert.equal(says("Mayor of Leeds", "May"), false);
});

void test("the field's name or its group tells an answer from a question", () => {
  assert.deepEqual(
    besideIn([
      "- generic [ref=e1]:",
      "  - generic [ref=e2]: Savings account",
      '  - combobox "Bank account type" [ref=e3]',
      "- generic [ref=e4]:",
      '  - generic [ref=e5]: "1977"',
      '  - combobox "1977 Year of birth" [ref=e6]',
      "- generic [ref=e7]:",
      "  - generic [ref=e8]:",
      '    - generic [ref=e9]: "*"',
      "    - text: Bank name",
      '  - combobox "* Bank name" [ref=e10]',
      '- group "Date of birth" [ref=e11]:',
      "  - generic [ref=e12]:",
      '    - generic [ref=e13]: "1968"',
      "    - combobox [ref=e14]",
      '- group "Date of birth" [ref=e15]:',
      "  - generic [ref=e16]:",
      "    - generic [ref=e17]: Month",
      "    - combobox [ref=e18]",
    ]),
    [
      ["e3", "Savings account"],
      ["e6", "1977"],
      ["e14", "1968"],
    ],
  );
});

void test("an open list beside its field, or a chip alone, still tells the answer", () => {
  assert.deepEqual(
    besideIn([
      "- generic [ref=e1]:",
      '  - generic [ref=e2]: "1977"',
      '  - combobox "Year of birth" [expanded] [ref=e3]',
      '  - listbox "Years" [ref=e4]:',
      '    - option "1976" [ref=e5]',
      '    - option "1977" [selected] [ref=e6]',
      "- generic [ref=e7]:",
      '  - generic [ref=e8]: "1968"',
      '  - combobox "Year of the course" [ref=e9]',
      '  - listbox "Towns" [ref=e10]',
      "- generic [ref=e11]:",
      '  - textbox "City" [ref=e12]',
      "  - generic [ref=e13]:",
      '    - button "Orchard Savings" [ref=e14]:',
      "      - text: Orchard Savings",
      '    - combobox "Bank name" [ref=e15]',
    ]),
    [
      ["e3", "1977"],
      ["e15", "Orchard Savings"],
    ],
  );
});

void test("a label that names the field by its answer first is no question", () => {
  assert.deepEqual(
    besideIn([
      "- generic [ref=e1]:",
      "  - generic [ref=e2]: Orchard Savings",
      '  - combobox "Orchard Savings Bank name" [ref=e3]',
      "- generic [ref=e4]:",
      "  - generic [ref=e5]: Bank name",
      '  - combobox "Bank name of your employer" [ref=e6]',
    ]),
    [["e3", "Orchard Savings"]],
  );
});

void test("a field with no name is asked by the words before the part that shows its answer", () => {
  const [bank, town] = answersBeside(
    [
      "- generic [ref=e1]:",
      "  - generic [ref=e2]: Bank name",
      "  - generic [ref=e3]:",
      "    - generic [ref=e4]: Cedar Trust",
      "    - combobox [ref=e5]",
      "- generic [ref=e6]:",
      "  - generic [ref=e7]: Nearest town",
      "  - generic [ref=e8]:",
      "    - generic [ref=e9]: Leeds",
      "    - combobox [ref=e10]",
    ].join("\n"),
  );
  assert.deepEqual([bank?.theirs, wordsOf(bank)], [true, ["Cedar Trust"]]);
  assert.equal(town, undefined);
});

void test("an answer that may be the question too is marked, and an open list is given", () => {
  const [account, year] = answersBeside(
    [
      "- generic [ref=e1]:",
      "  - generic [ref=e2]: Personal checking account",
      '  - combobox "Bank account type" [ref=e3]',
      "- generic [ref=e4]:",
      '  - generic [ref=e5]: "1977"',
      '  - combobox "Year of birth" [expanded] [ref=e6]',
      '  - listbox "Years" [ref=e7]:',
      '    - option "1977" [selected] [ref=e8]',
    ].join("\n"),
  );
  assert.deepEqual(
    account?.answers.map(({ words, unsure }) => [words, unsure]),
    [["Personal checking account", true]],
  );
  assert.equal(year?.list?.ref, "e7");
});

const part = (at: string, answer: string, name = "") => [
  `    - generic [ref=f${at}]:`,
  `      - generic [ref=g${at}]: "${answer}"`,
  `      - combobox${name} [ref=h${at}]`,
];

void test("each answer of one birth date is the person's, whose lists have no name of their own", () => {
  const found = answersBeside(
    [
      "- generic [ref=e1]:",
      "  - generic [ref=e2]: Date of birth",
      "  - generic [ref=e3]:",
      ...part("0", "14"),
      ...part("1", "May"),
      ...part("2", "1990", ' "Select..."'),
    ].join("\n"),
  );
  assert.deepEqual(
    found.map((beside) => [beside.field.ref, wordsOf(beside)]),
    [
      ["h0", ["14"]],
      ["h1", ["May"]],
      ["h2", ["1990"]],
    ],
  );
  // The page is asked about each, so it stays guarded when its words change.
  assert.deepEqual(
    found.map(({ theirs }) => theirs),
    [undefined, undefined, undefined],
  );
});

void test("an answer drawn over a list with a name of its own is sure, whatever stands over both", () => {
  const [beside] = answersBeside(
    [
      "- generic [ref=e1]:",
      "  - generic [ref=e2]: Date of birth",
      "  - generic [ref=e3]:",
      "    - generic [ref=e4]: May",
      '    - combobox "Month" [ref=e5]',
    ].join("\n"),
  );
  assert.deepEqual(wordsOf(beside), ["May"]);
  assert.equal(beside?.answers[0]?.unsure, undefined);
});

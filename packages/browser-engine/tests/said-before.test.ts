// Whose a list with no name is, once its answer stands beside its field and what it asks stands over
// both (said-before.ts, ARCHITECTURE §4.4). Made-up forms only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { isPersonsField } from "../src/guard/odd.ts";
import { fewestMs, speedTest, within } from "./guard/speed.ts";

const LIST = "combobox [ref=e6]";

/** A list in a part of its own, with the lines `said` over it and `near` beside it. */
const listUnder = (said: readonly string[], near: readonly string[], list = LIST) => [
  "- generic [ref=e1]:",
  // A line under another one starts with its own spaces.
  ...said.map((line) => (line.startsWith(" ") ? `  ${line}` : `  - ${line}`)),
  "  - generic [ref=e3]:",
  "    - generic [ref=e4]:",
  ...near.map((line) => `      - ${line}`),
  `      - ${list}`,
];

const isTheirs = (lines: readonly string[], ref = "e6", lists = new Map<string, boolean>()) => {
  const seen = elementsOf(lines.join("\n"), lists).get(ref);
  assert.ok(seen !== undefined);
  return isPersonsField(seen);
};

const BANK = "generic [ref=e2]: Bank name";
const ANSWER = "generic [ref=e5]: Cedar Trust";

const named = (name: string) => `combobox "${name}" [ref=e6]`;

// A drawn list shows its answer beside its field, where the question stands before a choice.
void test("a list with no name stays the person's once its answer stands beside it", () => {
  for (const said of ["Bank name", "Year of birth *", "اسم البنك"])
    for (const near of ["Select...", "Cedar Trust"]) {
      const lines = listUnder([`generic [ref=e2]: ${said}`], [`generic [ref=e5]: ${near}`]);
      assert.equal(isTheirs(lines), true, `${said}, ${near}`);
    }
});

void test("a mark, a caption or a name that says how to answer beside the answer changes nothing", () => {
  assert.equal(isTheirs(listUnder([BANK], ["generic [ref=e7]: ✱", ANSWER])), true);
  assert.equal(isTheirs(listUnder([BANK], [ANSWER, 'generic [ref=e7]: "*"'])), true);
  assert.equal(isTheirs(listUnder([BANK], ['generic [ref=e7]: "Selected:"', ANSWER])), true);
  assert.equal(isTheirs(listUnder([BANK], [ANSWER], named("Select..."))), true);
  const born = ["generic [ref=e2]: Date of birth"];
  assert.equal(isTheirs(listUnder(born, ['generic [ref=e5]: "14"'], named("Day"))), true);
});

// react-select tells a screen reader what was picked, between the label and the list.
void test("what the page tells a screen reader over the answer is not what the list asks", () => {
  for (const role of ["log", "status", "alert"])
    for (const told of [
      [`    - ${role} [ref=e7]: option Cedar Trust, selected.`],
      [`    - ${role} [ref=e7]:`, "      - generic [ref=e8]: option Cedar Trust, selected."],
    ]) {
      const lines = listUnder([BANK], [ANSWER]);
      assert.equal(isTheirs([...lines.slice(0, 3), ...told, ...lines.slice(3)]), true, role);
    }
});

void test("a heading over a list asks for its only field, and for none of several", () => {
  const heading = 'heading "Bank name" [level=4] [ref=e2]';
  const linked = [`${heading}:`, '  - link "Bank name" [ref=e8]'];
  const next = ["  - generic [ref=e9]: Nearest office", "  - textbox [ref=e10]"];
  const apart = ['  - heading "About you" [level=4] [ref=e11]', ...next];
  for (const said of [[heading], linked]) {
    const lines = listUnder(said, [ANSWER]);
    assert.equal(isTheirs(lines), true);
    assert.equal(isTheirs([...lines, ...apart]), true);
    assert.equal(isTheirs([...lines, ...next]), false);
  }
});

/** A list in a group named `name`, under the short question `asks`, with its answer. */
const inGroup = (name: string, asks: string) => [
  `- group "${name}" [ref=e1]:`,
  `  - generic [ref=e2]: ${asks}`,
  "  - generic [ref=e3]:",
  '    - generic [ref=e5]: "1990"',
  "    - combobox [ref=e6]",
];

void test("a heading in a block of its own asks for none of several fields after that block", () => {
  const head = ["generic [ref=e2]:", '    - heading "Bank details" [level=3] [ref=e7]'];
  const lines = listUnder(head, ["generic [ref=e5]: Country"]);
  const next = ["  - generic [ref=e8]:", "    - textbox [ref=e9]"];
  assert.equal(isTheirs(lines), true);
  assert.equal(isTheirs([...lines, ...next]), false);
});

void test("a short question is read with the name of the group around its list", () => {
  assert.equal(isTheirs(inGroup("Birth", "Date")), true);
  assert.equal(isTheirs(inGroup("Card", "Holder")), true);
  assert.equal(isTheirs(inGroup("Studies", "Date")), false);
});

/** The parts of a birth date, each a list in a part of its own with its answer, if it has one. */
const birthDate = (answers: readonly string[], asks = "generic [ref=e2]: Date of birth") => [
  "- generic [ref=e1]:",
  `  - ${asks}`,
  "  - generic [ref=e3]:",
  ...answers.flatMap((answer, at) => [
    `    - generic [ref=f${String(at)}]:`,
    ...(answer === "" ? [] : [`      - generic [ref=g${String(at)}]: "${answer}"`]),
    `      - combobox [ref=h${String(at)}]`,
  ]),
];

void test("each list of one question stays the person's, whichever they picked in", () => {
  const picked = [
    ["", "", ""],
    ["14", "", ""],
    ["", "May", ""],
    ["14", "May", ""],
    ["14", "May", "1990"],
  ];
  const heading = 'heading "Date of birth" [level=3] [ref=e2]';
  for (const answers of picked)
    for (const ref of ["h0", "h1", "h2"])
      for (const lines of [birthDate(answers), birthDate(answers, heading)])
        assert.equal(isTheirs(lines, ref), true, `${answers.join("/")} ${ref}`);
});

void test("the lists after one the page names a birth date ask for it too, once that shows an answer", () => {
  const lines = birthDate(["14", "", "1990"]).map((line) =>
    line.replace("combobox [ref=h0]", 'combobox "Date of birth" [ref=h0]'),
  );
  for (const ref of ["h0", "h1", "h2"]) assert.equal(isTheirs(lines, ref), true, ref);
});

void test("the button that opens a list, after its field or alone, is the person's as the list is", () => {
  const lists = new Map([["e7", false]]);
  const button = "      - button [ref=e7]";
  assert.equal(isTheirs([...listUnder([BANK], [ANSWER]), button], "e7", lists), true);
  assert.equal(isTheirs(listUnder([BANK], [ANSWER], "button [ref=e7]"), "e7", lists), true);
});

void test("a list with no name is the agent's where the words over its part ask for another thing", () => {
  const near = ["generic [ref=e5]: Job site"];
  const free = [
    ["generic [ref=e2]: How did you hear about us?"],
    // The words of another field.
    [BANK, 'textbox "Bank name" [ref=e7]'],
    [BANK, "textbox [ref=e7]", "generic [ref=e8]: Nearest office"],
    // The list of another question.
    ["generic [ref=e9]:", `  - ${BANK}`, `  - ${ANSWER}`, "  - combobox [ref=e7]"],
  ];
  for (const said of free) assert.equal(isTheirs(listUnder(said, near)), false, said.join());
  // The words beside it are a question, so those over them say nothing of it.
  const told = ["paragraph [ref=e2]: Your bank details stay with us."];
  const prompt = "generic [ref=e7]: Select...";
  for (const asks of ["How did you hear about us?", "Nearest office *", '"Team:"'])
    for (const after of [[], [prompt]])
      assert.equal(isTheirs(listUnder(told, [`generic [ref=e5]: ${asks}`, ...after])), false, asks);
  // What says how to answer is no question.
  assert.equal(isTheirs(listUnder([BANK], [ANSWER, "generic [ref=e7]: Required *"])), true);
});

/** A page whose list with no name stands after `size` rows, each with a line for a screen reader. */
function longPage(size: number): string {
  const rows = Array.from({ length: size }, (_, at) => [
    `  - generic [ref=r${String(at)}]: Row ${String(at)}`,
    `  - status [ref=s${String(at)}]: Saved`,
  ]).flat();
  const [first = "", ...rest] = listUnder([], [ANSWER]);
  return [first, ...rows, ...rest].join("\n");
}

speedTest(
  "a page with thousands of lines for a screen reader is read in time that grows as it",
  100,
  () => {
    const [short, long] = [longPage(1_000), longPage(4_000)];
    const base = fewestMs(() => elementsOf(short), "1,000 rows");
    within(
      fewestMs(() => elementsOf(long), "4,000 rows"),
      // Four times the rows, so four times the time, and not sixteen.
      2 * base,
      40,
      "4,000 rows",
    );
  },
);

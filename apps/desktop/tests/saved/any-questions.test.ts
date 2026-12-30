// Which fields of a page the stand-in agent takes for the form's questions, and which it requires.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AnyQuestion, anyQuestionsIn } from "./any-questions.ts";
import { questionsIn } from "./fill-ashby.ts";

const read = (...lines: readonly string[]) => anyQuestionsIn(lines.join("\n"));
const labels = (questions: readonly AnyQuestion[]) => questions.map(({ label }) => label);
const required = (questions: readonly AnyQuestion[]) =>
  labels(questions.filter((one) => one.required));

/** What a page requires that says `words` over a field with no mark. */
const says = (words: string) =>
  required(read(`- paragraph: ${words}`, '- textbox "Nickname" [ref=e1]'));

void test("a page requires every field only when it says so of every field", () => {
  for (const all of [
    "All fields are required",
    "All the questions below are mandatory.",
    "All fields are required unless marked optional",
    "All fields, unless marked optional, are required",
    "All fields except those marked optional are required",
    "All fields not marked as optional are required",
    "All fields, unless marked (optional), are required",
    "Todos los campos son obligatorios salvo los opcionales",
    "جميع الحقول مطلوبة",
  ])
    assert.deepEqual(says(all), ["Nickname"], all);
  for (const some of [
    "All fields marked with * are required",
    "All fields marked with an asterisk are required",
    "All fields with a star are mandatory",
    "Not all fields are required",
    "All fields are not required",
    "ليست جميع الحقول مطلوبة",
    "Fields with a star are required",
    "All fields marked with * are required, others are optional",
  ])
    assert.deepEqual(says(some), [], some);
  const apart = read(
    "- text: All fields can be edited later",
    '- textbox "Nickname" [ref=e1]',
    "- text: A CV is required",
  );
  assert.deepEqual(required(apart), []);
});

void test("a note on the marks takes none from the field that follows it", () => {
  const note = "- paragraph: All fields marked with * are required, others are optional";
  assert.deepEqual(required(read(note, '- textbox "Name" [required] [ref=e1]')), ["Name"]);
});

void test("a sentence with a bold word says the same, and two paragraphs are no sentence", () => {
  const nickname = '- textbox "Nickname" [ref=e1]';
  const email = '- textbox "Email" [ref=e2]';
  const bold = ["- paragraph:", "  - text: All fields are", "  - strong: required"];
  assert.deepEqual(required(read(...bold, nickname, email)), ["Nickname", "Email"]);
  const not = ["- paragraph:", "  - text: Not", "  - strong: all fields are required"];
  assert.deepEqual(required(read(...not, nickname, email)), []);
  const two = ["  - paragraph: All fields can be edited", "  - paragraph: A CV is required"];
  assert.deepEqual(required(read("- generic:", nickname, "- generic:", ...two)), []);
});

void test("a question that speaks of all the fields keeps its own mark", () => {
  for (const agrees of ["I confirm that all fields are accurate *", "أقر أن جميع الحقول صحيحة *"]) {
    const questions = read('- textbox "Name" [ref=e1]', `- checkbox "${agrees}" [ref=e2]`);
    assert.deepEqual(required(questions), [agrees]);
  }
  const under = read(
    '- textbox "Name" [ref=e1]',
    '- heading "All questions below are optional" [level=2] [ref=p1]',
    '- textbox "Phone" [ref=e2]',
  );
  assert.deepEqual(required(under), ["Name"]);
});

/** `count` fields, each named by `name` and its number, at the depth of `indent`. */
const fields = (name: string, count: number, indent: string) =>
  Array.from(
    { length: count },
    (_one, at) => `${indent}- textbox "${name} ${at + 1}" [ref=${name.toLowerCase()}${at + 1}]`,
  );

void test("a form is the block with most of the page's fields, and no smaller part of it", () => {
  const questions = read(
    "- generic [ref=p1]:",
    ...fields("Outside", 4, "  "),
    "- form:",
    ...fields("First", 2, "  "),
    "  - group [ref=p2]:",
    ...fields("Last", 3, "    "),
    '    - button "Submit" [ref=p3]',
  );
  assert.deepEqual(labels(questions), ["First 1", "First 2", "Last 1", "Last 2", "Last 3"]);
});

/** Which questions are held where one button that sends is `outside` the form and one `inside` it. */
const heldBy = (outside: string, inside: string) =>
  read(
    "- generic [ref=p1]:",
    `  - button "Next" ${outside}[ref=p2]`,
    "- form:",
    '  - textbox "Name" [ref=e1]',
    '  - checkbox "Send me job news by email" [ref=e2]',
    `  - button "Submit" ${inside}[ref=p3]`,
  ).map((one) => one.held);

void test("a last box waits only for a button of its own form that is off", () => {
  assert.deepEqual(heldBy("[disabled] ", ""), [false, false]);
  assert.deepEqual(heldBy("", "[disabled] "), [false, true]);
});

void test("a heading of one optional field takes no mark from the next one", () => {
  const email = '  - textbox "Email" [required] [ref=e2]';
  const under = (heading: string, first: string) =>
    required(read("- form:", `  - heading "${heading}" [level=3] [ref=p1]`, first, email));
  const nickname = '  - textbox "Nickname" [ref=e1]';
  assert.deepEqual(under("Nickname (optional)", nickname), ["Email"]);
  assert.deepEqual(under("Nickname - optional", nickname), ["Email"]);
  assert.deepEqual(under("Nickname (opcional)", nickname), ["Email"]);
  assert.deepEqual(under("Nickname（任意）", nickname), ["Email"]);
  assert.deepEqual(under("Nickname - opcional", nickname), ["Email"]);
  assert.deepEqual(under("Nickname (optional)", "  - textbox [ref=e1]"), ["Email"]);
  assert.deepEqual(under("Referee (optional)", nickname), []);
  const all = "- paragraph: All fields are required unless marked optional";
  const heading = '- heading "Nickname (optional)" [level=3] [ref=p1]';
  const next = '- textbox "Email" [ref=e2]';
  assert.deepEqual(required(read(all, heading, nickname.trim(), next)), ["Email"]);
  const part = read(
    '- textbox "Name" [ref=e1]',
    '- heading "Address (optional)" [level=3] [ref=p1]',
    '- textbox "Address" [ref=e2]',
    '- textbox "City" [ref=e3]',
  );
  assert.deepEqual(required(part), ["Name"]);
});

/** One of Ashby's questions, with `inside` for what its group holds under the label. */
const asked = (label: string, inside: string) => [
  "- generic [ref=g1]:",
  `  - generic [ref=g2]: ${label}*`,
  `  - ${inside}`,
];

/** The label of each of Ashby's `questions`, and how many controls it has. */
const inAshby = (...questions: readonly (readonly string[])[]) =>
  questionsIn(questions.flat().join("\n")).map((one) => [one.label, one.controls.length]);

void test("a question of Ashby's with no field to fill stays on the list", () => {
  const arrow = "button [ref=b1]";
  const name = 'textbox "Name" [ref=e1]';
  assert.deepEqual(inAshby(asked("Name", name), asked("Pronouns", arrow), asked("Team", arrow)), [
    ["Name", 1],
    ["Pronouns", 0],
    ["Team", 0],
  ]);
  const school = [
    "- generic [ref=g1]:",
    "  - generic [ref=g2]: Education*",
    "  - generic [ref=g3]:",
    "    - generic [ref=g4]: School*",
    '    - combobox "School" [ref=e1]',
  ];
  assert.deepEqual(inAshby(school), [["School", 1]]);
});

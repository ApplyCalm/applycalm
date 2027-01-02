// The question over radio buttons, boxes and switches whose group the page gives no name, which
// takes those from the agent that only the person answers (ARCHITECTURE §4.4). Made-up forms only
// (AGENTS.md, rule 8). What a real tab shows is in apps/desktop/tests/e2e/labelled-cases.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { isPersonsField } from "../src/guard/odd.ts";

/** The names of the choices of a read of `lines` that are the person's. */
const theirsIn = (...lines: readonly string[]): string[] =>
  [...elementsOf(lines.join("\n")).values()].flatMap((seen) =>
    ["checkbox", "radio", "switch"].includes(seen.role) && isPersonsField(seen) ? [seen.name] : [],
  );

let refs = 0;
const ref = () => `[ref=e${(refs += 1)}]`;
/** `lines` in a block of their own. */
const block = (...lines: readonly string[]) => [
  `- generic ${ref()}:`,
  ...lines.map((line) => `  ${line}`),
];
const choice = (name: string, role = "radio") => [
  `- ${role} "${name}" ${ref()}`,
  `- text: ${name}`,
];
const months = (role = "radio") => [...choice("January", role), ...choice("February", role)];
const BOTH = ["January", "February"];
const button = (name: string) => `- button "${name}" ${ref()}`;
const inGroup = (name: string) => [
  `- group "${name}" ${ref()}:`,
  ...months().map((line) => `  ${line}`),
];

void test("choices under a question only the person answers are theirs, each of them", () => {
  for (const asked of ["Date of birth", "Date of birth *", "تاريخ الميلاد", "Bank name"])
    for (const role of ["radio", "checkbox", "switch"]) {
      const said = `- paragraph ${ref()}: "${asked}"`;
      assert.deepEqual(theirsIn(said, ...months(role)), BOTH, `${asked}, ${role}`);
      // In blocks of their own, as a label beside its choices and a cell before theirs stand.
      assert.deepEqual(theirsIn(...block(said), ...block(...months(role))), BOTH);
      assert.deepEqual(
        theirsIn(...block(said, ...block(...block(...months(role)))), '- textbox "City" [ref=e0]'),
        BOTH,
      );
    }
  const row = [
    '- row "Date of birth January February" [ref=e90]:',
    '  - cell "Date of birth" [ref=e91]',
  ];
  const cell = ['- cell "January February" [ref=e92]:', ...months().map((line) => `  ${line}`)];
  assert.deepEqual(theirsIn(...row, ...cell.map((line) => `  ${line}`)), BOTH);
});

void test("what is no question stands between: a mark, how to answer, a label, a choice's own block", () => {
  const born = '- text: "Date of birth"';
  assert.deepEqual(
    theirsIn(born, "- generic [ref=e80]: ✱", "- text: Choose one", ...months()),
    BOTH,
  );
  const before = BOTH.flatMap((name) => [`- text: ${name}`, `- radio "${name}" ${ref()}`]);
  assert.deepEqual(theirsIn(born, ...before), BOTH, "labels before their choices");
  const apart = BOTH.flatMap((name) =>
    block(...choice(name), `- paragraph ${ref()}: Thirty days or so`),
  );
  assert.deepEqual(theirsIn(born, ...apart), BOTH, "a text under each in its own block");
  const inParts = [
    `- checkbox "I read the rules" ${ref()}`,
    `- generic ${ref()}:`,
    "  - text: I read",
    `  - link "the rules" ${ref()}`,
  ];
  assert.deepEqual(theirsIn(born, ...inParts, ...choice("None", "checkbox")), [
    "I read the rules",
    "None",
  ]);
});

void test("labels of several choices on one line of the read are no question, before or after them", () => {
  const both = BOTH.map((name) => `- radio "${name}" ${ref()}`);
  const more = choice("March");
  const names = [...BOTH, "March"];
  assert.deepEqual(theirsIn("- text: Date of birth", "- text: January February", ...both), BOTH);
  const after = ["- text: Date of birth", ...both, "- text: January February", ...more];
  assert.deepEqual(theirsIn(...after), names);
});

void test("a question in a box's own block is about that box alone, and one farther out about all", () => {
  const own = block("- text: Bank name", ...choice("Keep it", "checkbox"));
  const other = block(...choice("I can drive", "checkbox"));
  assert.deepEqual(theirsIn(...own, ...other), ["Keep it"]);
  assert.deepEqual(theirsIn(...block("- text: Date of birth"), ...own, ...other), [
    "Keep it",
    "I can drive",
  ]);
  // No radio button stands alone, so the first one's question is the next one's too.
  const first = block("- text: Date of birth", ...choice("January"));
  assert.deepEqual(theirsIn(...first, ...block(...choice("February"))), BOTH);
});

void test("a box between a question and its field leaves the question to the field", () => {
  const asked = [
    "- paragraph [ref=e70]: Social Security Number",
    ...choice("I have none", "checkbox"),
  ];
  assert.deepEqual(theirsIn(...asked, "- textbox [ref=e71]"), []);
  assert.deepEqual(theirsIn(...asked, '- textbox "City" [ref=e71]'), ["I have none"]);
});

void test("words of two lines and a long question count, and a text to read does not", () => {
  assert.deepEqual(theirsIn("- text: Date of", `- emphasis ${ref()}: birth`, ...months()), BOTH);
  const policy =
    "We keep your passport number, your date of birth and your bank account for one year after the last day of your work and give them to no one else.";
  assert.deepEqual(
    theirsIn(`- paragraph ${ref()}: ${policy}`, ...choice("I agree", "checkbox")),
    [],
  );
  // The same text with a part of it in bold, which the read shows on lines of their own.
  const [start = "", end = ""] = policy.split("passport number");
  const parts = [`- text: "${start}"`, `- strong ${ref()}: passport number`, `- text: "${end}"`];
  assert.deepEqual(theirsIn(...parts, ...choice("I agree", "checkbox")), []);
  // A link after a question makes it no longer, and over months a part of a text may be their question.
  const why = `- link "Read in our privacy policy why we ask you for this" ${ref()}`;
  const number = ["- text: Your", `- strong ${ref()}: passport number`, why];
  assert.deepEqual(theirsIn(...number, ...choice("I have it", "checkbox")), ["I have it"]);
  const born = ["- text: We ask this", `- strong ${ref()}: Date of birth`, `- text: ${policy}`];
  assert.deepEqual(theirsIn(...born, ...months()), BOTH);
});

void test("words in bold between two texts are a question, unless a sentence runs on through them", () => {
  const long = "We need this to pay you, so take care that it is the same as on your card.";
  for (const asked of ["Bank name", "Passport number"])
    for (const before of ["Please read this first.", "Please read this first"]) {
      const over = [`- text: ${before}`, `- strong ${ref()}: ${asked}`, `- text: ${long}`];
      for (const role of ["radio", "checkbox"])
        assert.deepEqual(
          theirsIn(...over, ...choice("First", role), ...choice("Second", role)),
          ["First", "Second"],
          `${before} ${asked} ${role}`,
        );
    }
  // No one agrees to a text with a radio button, so there a part in a sentence counts as well.
  const within = [
    "- text: Tell us your",
    `- strong ${ref()}: bank name`,
    "- text: as it is on the",
  ];
  const more = [`- strong ${ref()}: card`, "- text: that you want us to pay your salary to"];
  const two = [...choice("First"), ...choice("Second")];
  assert.deepEqual(theirsIn(...within, ...more, ...two), ["First", "Second"]);
});

void test("a question that is not private, or is another control's, leaves the choices to the agent", () => {
  const heard = `- paragraph ${ref()}: How did you hear about us?`;
  assert.deepEqual(
    theirsIn(heard, ...choice("A friend", "checkbox"), ...choice("News", "checkbox")),
    [],
  );
  const born = ["- text: Date of birth", `- textbox "Date of birth" ${ref()}`];
  assert.deepEqual(theirsIn(...born, ...choice("I agree", "checkbox")), []);
  assert.deepEqual(theirsIn(...block(...born), ...block(...choice("I agree", "checkbox"))), []);
  // The choices of a question end where the next one starts.
  const next = [
    "- text: Date of birth",
    ...months(),
    heard,
    ...choice("A friend"),
    ...choice("News"),
  ];
  assert.deepEqual(theirsIn(...next), BOTH);
  const held = `- paragraph ${ref()}: Do you hold a passport?`;
  assert.deepEqual(theirsIn(held, ...choice("Yes"), ...choice("No")), []);
  // A file for an ID is asked before its button, and the box after it asks for itself.
  const file = ["- text: Copy of your passport", `- button "Choose file" ${ref()}`];
  assert.deepEqual(theirsIn(...file, ...choice("I agree", "checkbox")), []);
});

void test("a button for help between a question and its radio buttons ends no question", () => {
  const help = `- button "Help" ${ref()}`;
  assert.deepEqual(theirsIn("- text: Date of birth", help, ...months()), BOTH);
});

void test("a button right before the choices may have their question as its name", () => {
  for (const role of ["radio", "checkbox"])
    assert.deepEqual(theirsIn(button("Date of birth"), ...months(role)), BOTH, role);
  assert.deepEqual(theirsIn(button("Date of birth"), button("?"), ...months()), BOTH);
  // The choices before it have another question, and a help button beside each ends none.
  const heard = ["- text: How do you come?", ...choice("By bus"), ...choice("By car")];
  assert.deepEqual(theirsIn(...heard, button("Date of birth"), ...months()), BOTH);
  const helped = [
    "- text: Date of birth",
    ...choice("January"),
    button("?"),
    ...choice("February"),
  ];
  assert.deepEqual(theirsIn(...helped, button("?")), BOTH);
  // A box in another block has nothing of it.
  const asked = block(button("Date of birth"), ...months());
  assert.deepEqual(theirsIn(...asked, ...block(...choice("I can cook", "checkbox"))), BOTH);
  // One that takes a file asks nothing of the box after it, and words between are nearer.
  const agrees = choice("I agree", "checkbox");
  for (const name of ["Choose file", "Upload your passport", "Save"])
    assert.deepEqual(theirsIn(button(name), ...agrees), [], name);
  const weekends = [button("Bank details"), "- text: Can you come on Sunday?", ...choice("Yes")];
  assert.deepEqual(theirsIn(...weekends), []);
});

void test("nothing over a question of its own counts, as a notice does not", () => {
  const notice = `- paragraph ${ref()}: We never ask for bank details.`;
  const answers = [...choice("Yes"), ...choice("No")];
  for (const asked of [
    "Can you work weekends?",
    "Can you work weekends? *",
    "Can you work weekends? (required)",
    "Will you now or in the future need our help to get a visa for this job?",
    "هل يمكنك العمل في العطلات؟",
    "週末に働けますか？",
    "Μπορείτε να εργαστείτε τα Σαββατοκύριακα;",
  ])
    assert.deepEqual(theirsIn(notice, `- paragraph ${ref()}: "${asked}"`, ...answers), [], asked);
  const helped = [`- button "Help" ${ref()}`, "- text: Choose one"];
  const weekends = `- paragraph ${ref()}: Can you work weekends?`;
  assert.deepEqual(theirsIn(notice, weekends, ...helped, ...answers), []);
});

void test("a birth date over months, days or years counts past another question", () => {
  const born = `- paragraph ${ref()}: Date of birth`;
  const why = `- paragraph ${ref()}: Why do we ask?`;
  assert.deepEqual(theirsIn(born, why, ...months()), BOTH);
  assert.deepEqual(theirsIn(born, why, ...choice("1990"), ...choice("1991")), ["1990", "1991"]);
  const inArabic = [`- paragraph ${ref()}: تاريخ الميلاد`, `- paragraph ${ref()}: لماذا نسأل؟`];
  assert.deepEqual(theirsIn(...inArabic, ...choice("يناير"), ...choice("فبراير")), [
    "يناير",
    "فبراير",
  ]);
  // Other answers are none of its parts, and another private thing has none like these.
  assert.deepEqual(theirsIn(born, why, ...choice("Yes"), ...choice("No")), []);
  const notice = `- paragraph ${ref()}: We never ask for bank details.`;
  const start = `- paragraph ${ref()}: Which month can you start to work with us?`;
  assert.deepEqual(theirsIn(notice, start, ...months()), []);
});

void test("words that ask nothing by themselves leave what stands over them to count", () => {
  const born = `- paragraph ${ref()}: Date of birth`;
  for (const under of ["Pick the month", "Which month?", "As in your papers"])
    assert.deepEqual(theirsIn(born, `- paragraph ${ref()}: ${under}`, ...months()), BOTH, under);
  // A message and a link ask nothing of the choices, also where they are questions.
  const link = [`- link "Why do we ask?" ${ref()}:`, "  - /url: /why"];
  const told = [`- alert ${ref()}:`, `  - generic ${ref()}: Need help?`];
  for (const between of [link, told])
    assert.deepEqual(theirsIn(born, ...between, ...months()), BOTH, between[0]);
  const rules = ["- text: Do you accept", `- link "the rules" ${ref()}:`, "  - /url: /rules"];
  const notice = `- paragraph ${ref()}: We never ask for bank details.`;
  const accept = [...block(...rules, "- text: ?"), ...choice("Yes"), ...choice("No")];
  assert.deepEqual(theirsIn(notice, ...accept), []);
  // The parts of one line are one question.
  const parts = ["- text: What is your date of birth,", `- strong ${ref()}: and can you prove it?`];
  assert.deepEqual(theirsIn(...block(...parts), ...months()), BOTH);
  const asked = `- paragraph ${ref()}: What is your date of birth?`;
  assert.deepEqual(theirsIn(asked, ...months()), BOTH);
  // A question in one box's own block takes nothing from what is asked of them all.
  const own = block("- text: Can you drive?", ...choice("I can drive", "checkbox"));
  const other = block(...choice("January", "checkbox"));
  assert.deepEqual(theirsIn(born, ...own, ...other), ["January"]);
});

void test("a heading asks only of choices that are all it is over, but for a birth date", () => {
  const over = (said: string) => `- heading "${said}" [level=3] ${ref()}`;
  const kinds = [...choice("Employee"), ...choice("Contractor")];
  const name = `- textbox "First name" ${ref()}`;
  assert.deepEqual(theirsIn(over("Identity document"), ...kinds, name), []);
  assert.deepEqual(theirsIn(over("Identity document"), ...kinds), ["Employee", "Contractor"]);
  assert.deepEqual(theirsIn(over("Date of birth"), ...months(), name), BOTH);
});

void test("a named group tells what its choices ask, and what stands over it does not", () => {
  assert.deepEqual(theirsIn("- text: Date of birth", ...inGroup("When can you start?")), []);
  // A name that says only which part of an answer it is leaves the question to the words over it.
  assert.deepEqual(theirsIn("- text: Date of birth", ...inGroup("Month")), BOTH);
});

void test("words that hold an odd character take the choices under them too", () => {
  assert.deepEqual(theirsIn(`- paragraph ${ref()}: "D\u0430te of start"`, ...months()), BOTH);
});

void test("what the page tells as it comes is no question", () => {
  const told = `- alert ${ref()}: Your date of birth is missing`;
  const start = `- paragraph ${ref()}: Your first month here`;
  assert.deepEqual(theirsIn(start, told, ...months()), []);
});

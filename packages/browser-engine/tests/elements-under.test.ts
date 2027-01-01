// The heading, the legend or the short line over a group of fields, which tells what a field named
// "Number" or "Issued by" in that group is a part of (ARCHITECTURE §4.4). Made-up forms only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { isPersonsField } from "../src/guard/odd.ts";
import { fewestMs, speedTest, within } from "./guard/speed.ts";

/** The names of the fields and lists of a read of `lines` that only the person fills. */
const theirsIn = (...lines: readonly string[]): string[] =>
  [...elementsOf(lines.join("\n")).values()]
    .filter(({ role }) => ["textbox", "combobox"].includes(role))
    .filter(isPersonsField)
    .map(({ name }) => name);

/** Of each field of `lines` named "Number", in order, whether it is the person's. */
const numbersIn = (...lines: readonly string[]): boolean[] =>
  [...elementsOf(lines.join("\n")).values()]
    .filter(({ name, role }) => role === "textbox" && name === "Number")
    .map((field) => isPersonsField(field));

let refs = 0;
const ref = () => `[ref=e${(refs += 1)}]`;
/** A row that holds a label and its field, as most forms draw one. */
const row = (name: string, role = "textbox"): string[] => [
  `  - generic ${ref()}:`,
  `    - generic ${ref()}: ${name}`,
  `    - ${role} "${name}" ${ref()}`,
];
/** The same label and field with nothing around the two. */
const flat = (name: string, role = "textbox"): string[] => [
  `  - text: ${name}`,
  `  - ${role} "${name}" ${ref()}`,
];
const line = (words: string) => `  - paragraph ${ref()}: ${words}`;
const heading = (words: string, level = 2) => `  - heading "${words}" [level=${level}] ${ref()}`;
const radio = (name: string): string[] => [
  `  - generic ${ref()}:`,
  `    - radio "${name}" ${ref()}`,
  `    - text: ${name}`,
];
/** A block that holds a line and the rows of its fields. */
const card = (words: string, ...names: readonly string[]) => [
  `  - generic ${ref()}:`,
  ...[line(words), ...names.flatMap((name) => row(name))].map((text) => `  ${text}`),
];
const FORM = "- generic [ref=f1]:";

void test("the parts of an ID under its line are the person's, whatever fields stand between", () => {
  for (const drawn of [row, flat]) {
    const read = [
      FORM,
      line("Passport"),
      ...drawn("Country of issue"),
      ...drawn("Series"),
      ...drawn("Number"),
      ...drawn("Date of issue"),
      ...drawn("Issued by"),
    ];
    assert.deepEqual(theirsIn(...read), ["Series", "Number", "Date of issue", "Issued by"]);
  }
});

void test("a heading and a legend count as a line does", () => {
  const fields = [...row("Country of issue"), ...row("Number"), ...row("Issued by")];
  assert.deepEqual(theirsIn(FORM, heading("Passport"), ...fields), ["Number", "Issued by"]);
  const legend = [`- group "Passport" ${ref()}:`, ...fields];
  assert.deepEqual(theirsIn(...legend), ["Number", "Issued by"]);
});

void test("the parts of an ID on a Ukrainian page are the person's, after the choice of its kind", () => {
  const read = [
    FORM,
    line("Паспорт"),
    ...radio("Паспорт старого зразка"),
    ...radio("ID карта"),
    ...row("Серія"),
    ...row("Номер"),
    ...row("Дата видачі"),
    ...row("Орган, що видав"),
  ];
  assert.deepEqual(theirsIn(...read), ["Серія", "Номер", "Дата видачі", "Орган, що видав"]);
});

void test("a radio group and a list between an ID's line and its number part them not", () => {
  const read = [
    FORM,
    line("Identity card"),
    `  - radiogroup "Which one do you have?" ${ref()}:`,
    `    - radio "The old one" ${ref()}`,
    `    - radio "The new one" ${ref()}`,
    line("Is it still good?"),
    ...radio("Yes"),
    ...radio("No"),
    ...row("Country", "combobox"),
    ...row("Number"),
  ];
  assert.deepEqual(theirsIn(...read), ["Number"]);
});

// A field with no name after a line of words.
const bare = (words: string) => [line(words), `  - textbox ${ref()}`];

void test("ID alone over a group heads an ID, and beside a field it names that field", () => {
  const parts = [...row("Country of issue"), ...row("Number"), ...row("Date")];
  assert.deepEqual(theirsIn(FORM, heading("ID"), ...parts), ["Number", "Date"]);
  for (const words of ["Job ID", "Requisition ID"])
    assert.deepEqual(theirsIn(FORM, heading(words), ...parts), []);
  const labelled = [...row("ID"), ...row("Date"), ...flat("ID"), ...flat("Date")];
  assert.deepEqual(theirsIn(FORM, ...labelled), []);
  assert.deepEqual(theirsIn(FORM, ...bare("ID"), ...bare("Date")), []);
});

void test("a line that says how to fill the fields of an ID ends no group", () => {
  const read = [
    FORM,
    line("Passport"),
    line("Main page"),
    ...row("Country of issue"),
    line("Write it as it is printed there, with every letter."),
    ...row("Number"),
  ];
  assert.deepEqual(theirsIn(...read), ["Number"]);
});

void test("a field with no name of its own takes its part from the words before it", () => {
  const read = [
    FORM,
    line("Passport"),
    ...flat("Country of issue"),
    "  - text: Number",
    `  - textbox ${ref()}`,
  ];
  assert.deepEqual(theirsIn(...read), [""]);
});

void test("an ID after an ordinary group, and an ordinary group after an ID, leave that one to the agent", () => {
  for (const over of [line, heading]) {
    const phone = [over("Phone"), ...row("Country code"), ...row("Number")];
    const course = [over("Last course"), ...row("School"), ...row("Date"), ...row("Issued by")];
    const passport = [over("Passport"), ...row("Country of issue"), ...row("Number")];
    assert.deepEqual(theirsIn(FORM, ...phone, ...course), []);
    assert.deepEqual(theirsIn(FORM, ...phone, ...course, ...passport), ["Number"]);
    assert.deepEqual(numbersIn(FORM, ...phone, ...course, ...passport), [false, true]);
    assert.deepEqual(theirsIn(FORM, ...passport, ...phone, ...course), ["Number"]);
    assert.deepEqual(numbersIn(FORM, ...passport, ...phone, ...course), [true, false]);
  }
});

void test("a group that holds its own line and its fields says nothing of the next group", () => {
  const read = [
    FORM,
    ...card("Passport", "Country of issue", "Number"),
    ...card("Do you have a work record book with you today?", "Series", "Number"),
  ];
  assert.deepEqual(theirsIn(...read), ["Number"]);
  assert.deepEqual(numbersIn(...read), [true, false]);
});

void test("under one heading far above, only what names a part of an ID is the person's", () => {
  const ordinary = ["First name", "Email", "Phone", "City", "Expected salary", "Start date"];
  const read = [
    FORM,
    heading("Passport office clerk", 1),
    ...ordinary.flatMap((name) => row(name)),
  ];
  assert.deepEqual(theirsIn(...read), []);
  const later = [...read, line("House"), ...row("Street"), ...row("Number")];
  assert.deepEqual(theirsIn(...later), []);
});

void test("the label of another field heads no group", () => {
  const read = [
    FORM,
    "  - text: Passport number",
    `  - textbox ${ref()}`,
    ...flat("Street"),
    ...flat("Number"),
  ];
  assert.deepEqual(theirsIn(...read), [""]);
});

void test("the words of a choice, a hint and a field's own label end no group", () => {
  const read = [
    FORM,
    line("Driving licence"),
    ...row("Country"),
    `  - img "Information" ${ref()}`,
    `  - alert ${ref()}: Choose your country`,
    "  - text: Required",
    `  - radio "Car" ${ref()}`,
    "  - text: Car",
    `  - checkbox ${ref()}`,
    "  - text: Lorry",
    "  - text: Date of issue",
    "  - text: day first",
    `  - textbox "Date of issue" ${ref()}`,
    "  - text: Number",
    "  - generic: '*'",
    `  - textbox "Number" ${ref()}`,
  ];
  assert.deepEqual(theirsIn(...read), ["Date of issue", "Number"]);
});

void test("a heading of a lower level ends no group, and one of the same level does", () => {
  const passport = [heading("Passport", 2), ...row("Country of issue")];
  const lower = [...passport, heading("Main page", 3), ...row("Number")];
  assert.deepEqual(theirsIn(FORM, ...lower), ["Number"]);
  const both = [FORM, ...lower, heading("Phone", 2), ...row("Number")];
  assert.deepEqual(theirsIn(...both), ["Number"]);
  assert.deepEqual(numbersIn(...both), [true, false]);
});

void test("a button beside its words, as one that opens a calendar, makes no group of them", () => {
  const read = [
    FORM,
    "  - text: Date of birth",
    `  - button "Open the calendar" ${ref()}`,
    ...flat("Street"),
    ...flat("Number"),
  ];
  assert.deepEqual(theirsIn(...read), []);
});

const LONG_PAGES: readonly [string, [number, number], string, (at: number) => string][] = [
  [
    "a long page of other words over bare numbers",
    [2_000, 500],
    "- text: Passport",
    (at) => `- text: Words ${at}\n- textbox "Number" [ref=e${at}]`,
  ],
  [
    "a long page of documents over bare numbers",
    [2_000, 500],
    "- text: Passport",
    (at) => `- text: Passport ${at}\n- textbox "Number" [ref=e${at}]`,
  ],
  [
    "one heading over a long page of the same field",
    [8_000, 1_000],
    '- heading "Passport" [level=2]',
    (at) => `- textbox "Issued by" [ref=e${at}]`,
  ],
  [
    "one heading over a long page of the same field with its words beside it",
    [6_000, 200],
    '- heading "Passport" [level=2]',
    (at) => `- generic:\n  - text: Date\n  - textbox [ref=e${at}]`,
  ],
];

// Each kind of page has a limit of its own. Two in one test went over it on GitHub's machines.
for (const [name, [long, short], first, each] of LONG_PAGES) {
  const page = (size: number) =>
    [first, ...Array.from({ length: size }, (_, at) => each(at))].join("\n");
  speedTest(`${name} is read in time that grows with its length alone`, 100, () => {
    const took = (size: number) => fewestMs(() => elementsOf(page(size)), page(1));
    within(took(long), (long / short) * took(short), 40, page(1));
  });
}

void test("a name as it is on an ID is the person's under a heading that names a document", () => {
  const name = "Nama Sesuai KTP";
  assert.deepEqual(theirsIn(FORM, heading("Data diri"), ...row(name), ...row("Email")), []);
  assert.deepEqual(theirsIn(FORM, ...flat(name), ...flat("Email")), []);
  for (const drawn of [row, flat])
    assert.deepEqual(theirsIn(FORM, heading("Kartu identitas"), ...drawn(name)), [name]);
});

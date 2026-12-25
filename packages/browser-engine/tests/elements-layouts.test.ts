// Which fields of a form are the parts of an ID, in each way a page may draw its groups (ARCHITECTURE
// §4.4). Each layout holds a group before the ID, the ID and a group after it, with labels the page
// links to their fields and with labels it doesn't. Made-up forms only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { isPersonsField } from "../src/guard/odd.ts";

/** A group of a form: its title and the names of its fields. */
interface Group {
  readonly title: string;
  readonly names: readonly string[];
}

/** Draws one group, each field through `field`, which gives the line of it. */
type Draw = (group: Group, field: (name: string) => string) => string[];

const inside = (lines: readonly string[], by = 2) => lines.map((line) => " ".repeat(by) + line);
const block = (role: string, ...lines: readonly string[]) => [`- ${role}:`, ...inside(lines)];
const heading = (title: string) => `- heading "${title}" [level=2]`;
const label = (name: string) => `- generic: ${name}`;

const flat: Draw = ({ names }, field) => names.flatMap((name) => [label(name), field(name)]);
const rows: Draw = ({ names }, field) =>
  names.flatMap((name) => block("generic", label(name), field(name)));
const deep: Draw = ({ names }, field) =>
  names.flatMap((name) =>
    block("generic", ...block("generic", label(name)), ...block("generic", field(name))),
  );
const table: Draw = ({ names }, field) =>
  block(
    "table",
    ...block(
      "rowgroup",
      ...names.flatMap((name) =>
        block(`row "${name}"`, `- cell "${name}"`, ...block("cell", field(name))),
      ),
    ),
  );
const terms: Draw = ({ names }, field) =>
  names.flatMap((name) => [`- term: ${name}`, ...block("definition", field(name))]);
const items: Draw = ({ names }, field) =>
  block("list", ...names.flatMap((name) => block("listitem", label(name), field(name))));

/** The ways to draw the fields of a group, and the ways to put its title over them. */
const FIELDS: readonly (readonly [string, Draw])[] = [
  ["one after the other", flat],
  ["in a row each", rows],
  ["two blocks deep", deep],
  ["in a table", table],
  ["in a description list", terms],
  ["in a list", items],
];
const TITLES: readonly (readonly [string, (draw: Draw) => Draw])[] = [
  ["under a heading", (draw) => (group, field) => [heading(group.title), ...draw(group, field)]],
  ["under a line", (draw) => (group, field) => [label(group.title), ...draw(group, field)]],
  [
    "under a heading in a block of its own",
    (draw) => (group, field) => [
      ...block("generic", heading(group.title)),
      ...block("generic", ...draw(group, field)),
    ],
  ],
  [
    "in a card with a heading",
    (draw) => (group, field) =>
      block("generic", ...block("generic", heading(group.title)), ...draw(group, field)),
  ],
  [
    "in a fieldset",
    (draw) => (group, field) => block(`group "${group.title}"`, ...draw(group, field)),
  ],
  [
    "in a fieldset that only says it is required",
    (draw) => (group, field) =>
      block('group "Required"', heading(group.title), ...draw(group, field)),
  ],
  [
    "in a named section",
    (draw) => (group, field) => block(`region "${group.title}"`, ...draw(group, field)),
  ],
  [
    "in a frame",
    (draw) => (group, field) => block("iframe", heading(group.title), ...draw(group, field)),
  ],
];

/** Tells which fields of `groups` only the person fills, as "title: name". */
function theirs(draw: Draw, groups: readonly Group[], linked: boolean): string[] {
  const refs = new Map<string, string>();
  const lines = groups.flatMap((group) =>
    draw(group, (name) => {
      const ref = `e${refs.size + 1}`;
      refs.set(ref, `${group.title}: ${name}`);
      return linked ? `- textbox "${name}" [ref=${ref}]` : `- textbox [ref=${ref}]`;
    }),
  );
  return [...elementsOf(block("generic", ...lines).join("\n"))]
    .filter(([, seen]) => isPersonsField(seen))
    .map(([ref]) => refs.get(ref) ?? ref);
}

// The parts after the country are the ID's, and the same names in the other groups are not.
const PAGES: readonly (readonly [string, readonly Group[], string])[] = [
  [
    "English",
    [
      { title: "Your most recent training course", names: ["School", "Date", "Issued by"] },
      { title: "Passport", names: ["Country", "Series", "Number", "Date", "Issued by"] },
      { title: "Education", names: ["School", "Year", "Number"] },
    ],
    "Passport",
  ],
  [
    "Ukrainian",
    [
      { title: "Освіта", names: ["Заклад", "Рік"] },
      { title: "Паспорт", names: ["Країна", "Серія", "Номер", "Дата видачі", "Ким видано"] },
      { title: "Останнє місце роботи", names: ["Компанія", "Дата"] },
    ],
    "Паспорт",
  ],
  [
    "German",
    [
      { title: "Ausbildung", names: ["Schule", "Jahr"] },
      { title: "Personalausweis", names: ["Land", "Nummer", "Datum", "Ausgestellt von"] },
      { title: "Weiterbildungen und Kurse der letzten Jahre", names: ["Ort", "Datum"] },
    ],
    "Personalausweis",
  ],
  [
    "Arabic",
    [
      { title: "التعليم", names: ["المدرسة", "السنة"] },
      { title: "جواز السفر", names: ["البلد", "الرقم", "التاريخ", "جهة الإصدار"] },
      { title: "آخر دورة", names: ["المكان", "التاريخ"] },
    ],
    "جواز السفر",
  ],
];

for (const [titled, over] of TITLES)
  for (const [drawn, fields] of FIELDS)
    void test(`fields ${drawn}, ${titled}: the ID's parts alone are the person's`, () => {
      for (const [language, groups, id] of PAGES)
        for (const linked of [true, false]) {
          const names = groups.find(({ title }) => title === id)?.names.slice(1) ?? [];
          assert.deepEqual(
            theirs(over(fields), groups, linked),
            names.map((name) => `${id}: ${name}`),
            `${language}, ${linked ? "linked" : "no linked"} labels`,
          );
        }
    });

const field = (name: string) => `- textbox "${name}"`;
const yesNo = ['- radio "Yes"', "- text: Yes", '- radio "No"', "- text: No"];
const licence = "Do you have a driving licence?";
const upload = '- button "Upload a scan"';

/** What a form shows, its lines, and the names of the fields and choices only the person fills. */
const CASES: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  [
    "a fieldset that asks yes or no about an ID, then ordinary fields",
    [...block(`group "${licence}"`, ...yesNo), field("Email"), field("City"), field("Date")],
    [],
  ],
  [
    "a yes or no question about a passport, then a year",
    [label("Do you have a passport?"), ...yesNo, field("Year")],
    [],
  ],
  [
    "the same question, then what only an ID has",
    [label("Do you have a passport?"), ...yesNo, field("Number"), field("Issued by")],
    ["Number", "Issued by"],
  ],
  [
    "a heading over a yes or no, then another heading",
    [heading("Driving licence"), ...yesNo, heading("Education"), field("School"), field("Year")],
    [],
  ],
  [
    "a heading over an upload, then another heading",
    [heading("Passport"), upload, heading("Education"), field("School"), field("Year")],
    [],
  ],
  [
    "the steps of a form over its heading",
    [
      ...block(
        "list",
        ...["Personal details", "Education", "Passport", "Review"].map(
          (step) => `- listitem: ${step}`,
        ),
      ),
      heading("Education"),
      field("School"),
      field("Year"),
    ],
    [],
  ],
  [
    "the steps of a form over its fields",
    [
      ...block("list", "- listitem: Education", ...block("listitem", "- text: Passport")),
      field("School"),
      field("Year"),
    ],
    [],
  ],
  [
    "a named list of steps over the fields",
    [
      ...block('list "Your progress"', "- listitem: Education", "- listitem: Passport"),
      field("School"),
      field("Issued by"),
    ],
    [],
  ],
  [
    "a heading whose first field has the same name",
    [heading("Passport"), label("Passport"), field("Passport"), field("Issued by")],
    ["Issued by"],
  ],
  [
    "a group whose first field has its name, after an ID",
    [heading("Passport"), field("Country"), heading("Course"), field("Course"), field("Year")],
    [],
  ],
  [
    "a line whose end is the name of the field after it",
    [label("Passport"), field("Port"), field("Issued by")],
    ["Issued by"],
  ],
  [
    "tabs, with the first one open",
    [
      ...block("tablist", '- tab "Education" [selected]', '- tab "Passport"'),
      ...block('tabpanel "Education"', field("School"), field("Year")),
    ],
    [],
  ],
  [
    "a tab panel of an ID",
    block('tabpanel "Passport"', field("Country"), field("Series"), field("Date of issue")),
    ["Series", "Date of issue"],
  ],
  [
    "boxes with their names after them, then a date",
    [
      '- checkbox "Passport"',
      "- text: Passport",
      '- checkbox "Visa"',
      "- text: Visa",
      field("Date"),
    ],
    [],
  ],
  [
    "boxes that no label names, then a date and a series",
    [
      "- checkbox",
      "- text: Passport",
      "- checkbox",
      "- text: Visa",
      field("Date"),
      field("Series"),
    ],
    ["Series"],
  ],
  [
    "a frame with a group of its own under the page's heading",
    [
      heading("Passport"),
      ...block("iframe", label("Last course"), field("Year"), field("Issued by")),
      field("Number"),
    ],
    ["Number"],
  ],
  [
    "a frame that names no group under the page's heading",
    [heading("Passport"), ...block("iframe", field("Country"), field("Issued by"))],
    ["Issued by"],
  ],
  [
    "a heading of eight long words",
    [
      label(
        "Reisepassinformationen beziehungsweise Personalausweisinformationen entsprechend Aufenthaltsgenehmigung",
      ),
      field("Land"),
      field("Ausgestellt von"),
    ],
    ["Ausgestellt von"],
  ],
  [
    "a hint of five to eight words among the fields of an ID",
    [
      label("Passport"),
      field("Country"),
      label("Exactly as it is printed there"),
      field("Number"),
      label("Only letters and digits without any spaces"),
      field("Issued by"),
    ],
    ["Number", "Issued by"],
  ],
  [
    "a list of choices whose question is a part of the ID",
    [
      heading("Passport"),
      ...block('radiogroup "Issued by"', '- radio "Town"', '- radio "State"'),
      heading("Last course"),
      ...block('radiogroup "Issued by"', '- radio "School"'),
    ],
    ["Town", "State"],
  ],
  [
    "a field named by its placeholder beside a label it isn't linked to",
    [heading("Passport"), label("Series"), field("AB 1234"), label("Colour"), field("Red")],
    ["AB 1234"],
  ],
  [
    "a sublevel of an ID's heading",
    [
      heading("Passport"),
      '- heading "Main page" [level=3]',
      field("Country"),
      '- heading "Stamp" [level=3]',
      field("Date"),
    ],
    ["Date"],
  ],
];

for (const [name, lines, held] of CASES)
  void test(`${name}: ${held.length === 0 ? "nothing is" : held.join(", ")} the person's`, () => {
    let ref = 0;
    const read = block("generic", ...lines).map((line) =>
      /- (?:textbox|radio|checkbox|button)/.test(line)
        ? line.replace(/^( *- \w+(?: "[^"]*")?)/, `$1 [ref=e${(ref += 1)}]`)
        : line,
    );
    const found = [...elementsOf(read.join("\n")).values()].filter(isPersonsField);
    assert.deepEqual(
      found.map((seen) => seen.name),
      held,
    );
  });

void test("a button that opens a list is a part of the ID over it, by the words beside it", () => {
  const read = [
    heading("Passport"),
    label("Country"),
    '- button "Select" [ref=e1]',
    label("Issued by"),
    '- button "Select" [ref=e2]',
    label("Date of issue"),
    '- button "Date of issue 2024" [ref=e3]',
    heading("Last course"),
    label("Issued by"),
    '- button "Select" [ref=e4]',
  ].join("\n");
  const lists = new Map([
    ["e1", false],
    ["e2", false],
    ["e3", true],
    ["e4", false],
  ]);
  const under = [...elementsOf(read, lists)].flatMap(([ref, seen]) =>
    seen.under === undefined ? [] : [[ref, seen.under]],
  );
  assert.deepEqual(under, [
    ["e2", "Passport"],
    ["e3", "Passport"],
  ]);
});

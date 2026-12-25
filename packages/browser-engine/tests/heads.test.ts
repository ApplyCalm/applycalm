// Which fields a heading or a line over them leaves to the person, and which it does not, in the ways
// a form puts words, hints, choices and buttons around its fields (ARCHITECTURE §4.4). Made-up forms
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { block, drawn, field, heading, heldIn, label, yesNo } from "./read-lines.ts";

const licence = "Do you have a driving licence?";
const help = '- button "Help"';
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
  [
    "a group of choices inside a part of the ID, and a choice after it",
    [
      heading("Passport"),
      ...block(
        'radiogroup "Issued by"',
        ...block('radiogroup "Kind of office"', '- radio "Town"', '- radio "State"'),
        '- radio "Abroad"',
      ),
    ],
    ["Town", "State", "Abroad"],
  ],
  [
    "the steps of a form, each a heading, over its fields",
    [
      ...block(
        "list",
        ...["Education", "Passport"].flatMap((step) => block("listitem", heading(step))),
      ),
      ...drawn("School", "Number", "Issued by"),
    ],
    [],
  ],
  [
    "counters and short hints among the fields of an ID",
    [
      label("Passport"),
      field("Country"),
      label("0/10"),
      field("Number"),
      label("10 digits"),
      field("Date"),
      label("Digits only"),
      field("Issued by"),
    ],
    ["Number", "Date", "Issued by"],
  ],
  [
    "a mark between a label and its field",
    [
      heading("Passport"),
      label("Series"),
      label("*"),
      field("AB"),
      label("Number"),
      label("✱"),
    ].concat(field("12")),
    ["AB", "12"],
  ],
  [
    "a help button between a label and its field",
    [heading("Passport"), label("Series"), help, field("AB"), label("Issued by"), help, field("")],
    ["AB", ""],
  ],
  [
    "a line that names an ID between two lines that name a field",
    [label("Country"), label("Passport"), ...drawn("Country", "Number")],
    ["Number"],
  ],
  [
    "the number of an ID over a field that is only a number",
    [label("Passport number"), ...drawn("Number", "Series", "Issued by")],
    ["Number", "Series", "Issued by"],
  ],
  [
    "a label shown twice, then a house",
    [label("Passport number"), ...drawn("Passport number", "Street", "Number")],
    ["Passport number"],
  ],
  [
    "a title that holds the name of its first field, after an ID",
    [
      label("Passport"),
      ...drawn("Number"),
      label("Your last training"),
      ...drawn("Training", "Date"),
    ],
    ["Number"],
  ],
  [
    "a question about an ID, then names that hold a number",
    [
      label("Haben Sie einen Reisepass?"),
      '- radio "Ja"',
      "- text: Ja",
      '- radio "Nein"',
      "- text: Nein",
      ...drawn("Datum / Nummer", "Номер 1", "№ 1", "Datum"),
    ],
    ["Datum / Nummer", "Номер 1", "№ 1"],
  ],
  [
    "a heading with a letter that only looks like its own",
    [heading("Passp\u043Ert"), ...drawn("Series", "Number", "Issued by")],
    ["Series", "Number", "Issued by"],
  ],
  [
    "a heading with a picture",
    [heading("\u2708\uFE0F Travel"), ...drawn("Series", "Number", "Date")],
    [],
  ],
  [
    "a list that holds only choices",
    block(
      "list",
      ...block(
        "listitem",
        label("Passport"),
        ...block('group "Issued by"', '- radio "Town"', '- radio "State"'),
      ),
    ),
    ["Town", "State"],
  ],
  ...["Reisepassnummer", "Paspoortnummer", "护照号码", "パスポート番号", "여권번호"].map(
    (name) =>
      [
        `one field for ${name}, then a house`,
        [label(name), field(""), ...drawn("Straße", "Nummer")],
        [""],
      ] as const,
  ),
];

for (const [name, lines, held] of CASES)
  void test(`${name}: ${held.length === 0 ? "nothing is" : held.join(", ")} the person's`, () => {
    assert.deepEqual(heldIn(lines), held);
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

void test("a list button after a yes or no question about a licence asks for any year", () => {
  // The read without the controls the page hides shows only the words of the two choices.
  const read = [
    label(licence),
    "- text: Yes",
    "- text: No",
    label("Year"),
    '- button "Select" [ref=e1]',
  ];
  assert.equal(elementsOf(read.join("\n"), new Map([["e1", false]])).get("e1")?.under, undefined);
});

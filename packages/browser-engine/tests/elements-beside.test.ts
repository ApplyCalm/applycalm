// The words beside a field whose own name does not show in them, by which the guard knows what the
// field asks (ARCHITECTURE §4.4). Made-up forms only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";
import { isPersonsField } from "../src/guard/odd.ts";

const besideOf = (lines: readonly string[], ref: string) =>
  elementsOf(lines.join("\n")).get(ref)?.beside;

void test("a field with no name carries the words before it in the nearest block that has any", () => {
  const tree = [
    "- list [ref=e1]:",
    "  - listitem [ref=e2]:",
    "    - generic [ref=e3]:",
    "      - generic [ref=e4]:",
    "        - text: Passport number",
    "        - generic [ref=e5]: ✱",
    "      - textbox [required] [ref=e6]",
    "  - listitem [ref=e7]:",
    "    - generic [ref=e8]: Which team suits you?",
    "    - combobox [ref=e9]:",
    '      - option "Support"',
  ];
  assert.equal(besideOf(tree, "e6"), "Passport number ✱");
  assert.equal(besideOf(tree, "e9"), "Which team suits you?");
});

void test("a field whose name shows in the words before it carries none, nor does one with no words", () => {
  const tree = [
    "- generic [ref=e1]:",
    "  - paragraph [ref=e4]: We never ask for a password.",
    "  - text: First name",
    "  - generic [ref=e5]: ✱",
    '  - textbox "First name✱" [ref=e2]',
    "- text: Passport number",
    '- textbox "number" [ref=e6]',
    '- textbox "Search" [ref=e3]',
  ];
  assert.equal(besideOf(tree, "e2"), undefined);
  // A name that is only a word of them does not show in them.
  assert.equal(besideOf(tree, "e6"), "Passport number");
  assert.equal(besideOf(["- textbox [ref=e3]"], "e3"), undefined);
});

void test("another field's value and options are its own, and a field with no words between asks what it asks", () => {
  const tree = [
    "- generic [ref=e1]:",
    "  - text: Passport number",
    "  - textbox [ref=e2]: K7731905",
    "  - textbox [ref=e3]",
    "  - textbox [ref=e6]:",
    "    - /placeholder: A1234567",
    "    - text: K7731905",
    "  - textbox [ref=e7]",
    "  - text: Team",
    "  - combobox [ref=e4]:",
    '    - option "Support" [selected]',
    "  - textbox [ref=e5]",
  ];
  assert.equal(besideOf(tree, "e2"), "Passport number");
  assert.equal(besideOf(tree, "e3"), "Passport number");
  assert.equal(besideOf(tree, "e7"), "Passport number");
  assert.equal(besideOf(tree, "e4"), "Team");
  assert.equal(besideOf(tree, "e5"), "Team");
});

void test("a heading, a table's cell and a button between the words and the field are read past", () => {
  const tree = [
    '- heading "Passport number" [level=3] [ref=e1]',
    '- button "What is this?" [ref=e2]',
    "- textbox [ref=e3]",
    '- row "Date of birth" [ref=e4]:',
    '  - cell "Date of birth" [ref=e5]',
    "  - cell [ref=e6]:",
    "    - textbox [ref=e7]",
  ];
  assert.equal(besideOf(tree, "e3"), "Passport number");
  assert.equal(besideOf(tree, "e7"), "Date of birth");
});

/** A list named `first`, then an email in a block of its own, under words of the page. */
const form = (first: string) => [
  "- text: Bank account",
  "- generic [ref=e1]:",
  "  - generic [ref=e2]:",
  `    - combobox ${first}[ref=e3]:`,
  '      - option "Leeds"',
  "  - generic [ref=e4]:",
  "    - text: Email",
  '    - textbox "Email" [ref=e5]',
];

void test("a named field reads no words from a block it shares with another field, and one with no name does", () => {
  assert.equal(besideOf(form('"Office" '), "e3"), undefined);
  assert.equal(besideOf(form(""), "e3"), "Bank account");
  const alone = [
    "- listitem [ref=e1]:",
    "  - generic [ref=e2]: Date of birth",
    "  - generic [ref=e3]:",
    '    - textbox "DD/MM/YYYY" [ref=e4]',
    "- listitem [ref=e5]:",
    '  - textbox "Email" [ref=e6]',
  ];
  assert.equal(besideOf(alone, "e4"), "Date of birth");
});

void test("words after the field before, in a block of its own, are that field's", () => {
  const tree = [
    "- generic [ref=e1]:",
    "  - generic [ref=e2]:",
    '    - combobox "Pay" [ref=e3]',
    "    - text: Bank account",
    "  - textbox [ref=e4]",
    "  - text: Bank account",
    "  - textbox [ref=e5]",
  ];
  assert.equal(besideOf(tree, "e4"), "Pay");
  assert.equal(besideOf(tree, "e5"), "Bank account");
});

/** Three lists for one date under `asks`, each named by its part of the date, or by nothing. */
const dated = (asks: string, parts: readonly string[], wrapped: boolean) => [
  "- generic [ref=e1]:",
  `  - generic [ref=e2]: ${asks}`,
  "  - generic [ref=e3]:",
  ...parts.flatMap((part, at) => {
    const list = `- combobox ${part === "" ? "" : `"${part}" `}[ref=d${at}]`;
    return wrapped
      ? [`    - generic [ref=g${at}]:`, `      - text: ${part}`, `      ${list}`]
      : [`    ${list}`];
  }),
];

void test("each part of a date asks what the words over the date ask", () => {
  const names = [
    ["", "", ""],
    ["Day", "Month", "Year"],
    ["يوم", "الشهر", "السنة"],
    ["اليَوم", "الشَّهر", "السَّنة"],
    ["اليوم", "الشهر", "السنه"],
    ["DD", "MM", "YYYY"],
  ];
  for (const parts of names)
    for (const wrapped of parts[0] === "" ? [false] : [false, true]) {
      const tree = dated("Date of birth ✱", parts, wrapped);
      for (const ref of ["d0", "d1", "d2"])
        assert.match(besideOf(tree, ref) ?? "", /^Date of birth ✱/, `${parts.join()} ${ref}`);
    }
});

void test("a name that is only a part of the words beside it does not hide them", () => {
  const tree = ["- text: Passport", "- text: Number", '- textbox "Number" [ref=e1]'];
  assert.equal(besideOf(tree, "e1"), "Passport Number");
  assert.equal(besideOf(["- text: Number", '- textbox "Number" [ref=e1]'], "e1"), undefined);
});

void test("a required mark is no word, neither alone in a block nor after a name", () => {
  const alone = [
    "- generic [ref=e1]: Passport number",
    "- generic [ref=e2]:",
    '  - generic [ref=e3]: "*"',
    "  - textbox [ref=e4]",
  ];
  assert.match(besideOf(alone, "e4") ?? "", /^Passport number/);
  const marked = [
    "- text: Never send a password.",
    "- text: Email ✱",
    '- textbox "Email" [ref=e1]',
  ];
  assert.equal(besideOf(marked, "e1"), undefined);
});

void test("a named field in a frame reads no words of the page around the frame", () => {
  const tree = [
    "- text: Passport number",
    "- iframe [ref=e1]:",
    "  - generic [ref=f1e1]:",
    '    - textbox "Email" [ref=f1e2]',
  ];
  assert.equal(besideOf(tree, "f1e2"), undefined);
});

void test("a name that only tells how to answer does not name the field", () => {
  const hints = [
    "Type your response",
    "Type here...",
    "Your answer",
    "Select...",
    "Please select an option",
    "DD/MM/YYYY",
    "Required",
    "*",
    "اكتب هنا",
    "اكتب إجابتك هنا",
    "اختر خيارًا",
    "يرجى الاختيار",
    "الرجاء الاختيار",
    "إجابتك",
    "اختياري",
    "اختر",
    "يوم/شهر/سنة",
  ];
  for (const hint of hints) {
    const tree = [
      "- generic [ref=e1]: Passport number",
      "- generic [ref=e2]:",
      `  - textbox "${hint}" [ref=e3]`,
      "- generic [ref=e4]: Email",
      "- generic [ref=e5]:",
      `  - textbox "${hint}" [ref=e6]`,
      "- generic [ref=e7]: Date of birth",
      `- generic [ref=e8]: ${JSON.stringify(hint)}`,
      `- textbox "${hint}" [ref=e9]`,
    ];
    assert.equal(besideOf(tree, "e3"), "Passport number", hint);
    assert.equal(besideOf(tree, "e6"), "Email", hint);
    assert.match(besideOf(tree, "e9") ?? "", /^Date of birth/, hint);
  }
});

void test("a text box inside a drawn list carries the words beside the list", () => {
  const tree = [
    "- generic [ref=e1]: Passport number",
    "- combobox [ref=e2]:",
    "  - textbox [ref=e3]",
  ];
  assert.equal(besideOf(tree, "e3"), "Passport number");
});

void test("a heading says its name and its text", () => {
  const tree = ['- heading "Passport number" [level=3] [ref=e1]: Required', "- textbox [ref=e2]"];
  assert.equal(besideOf(tree, "e2"), "Passport number Required");
});

void test("words in brackets alone say how to answer the question above them", () => {
  const tree = [
    '- heading "Passport number" [level=4] [ref=e1]',
    "- list [ref=e2]:",
    "  - text: (letters and digits)",
    "  - generic [ref=e3]: ✱",
    '  - textbox "Type your response" [ref=e4]',
  ];
  assert.equal(besideOf(tree, "e4"), "Passport number (letters and digits) ✱");
  // With nothing above them, or another field's question, they may be the question.
  const alone = ["- text: (Passport number)", "- textbox [ref=e1]"];
  assert.equal(besideOf(alone, "e1"), "(Passport number)");
  const after = [
    "- text: Town",
    "- textbox [ref=e1]",
    "- text: (Passport number)",
    "- textbox [ref=e2]",
  ];
  assert.equal(besideOf(after, "e2"), "Town (Passport number)");
});

void test("a field nothing names asks what the named field right before it does", () => {
  const split = [
    "- text: Social security number",
    '- textbox "Social security number" [ref=e1]',
    "- textbox [ref=e2]",
    "- textbox [ref=e3]",
    '- combobox "Date of birth" [ref=e4]',
    '- combobox "Month" [ref=e5]',
    '- combobox "Year" [ref=e6]',
  ];
  assert.equal(besideOf(split, "e1"), undefined);
  for (const ref of ["e2", "e3"]) assert.equal(besideOf(split, ref), "Social security number");
  for (const ref of ["e5", "e6"]) assert.equal(besideOf(split, ref), "Date of birth");
});

/** A date of birth, then a group named `group` with two lists. */
const under = (group: string) => [
  "- text: Date of birth",
  "- textbox [ref=e1]",
  `- group "${group}" [ref=e2]:`,
  '  - combobox "Month" [ref=e3]',
  '  - combobox "Year" [ref=e4]',
];

void test("a group with a name of its own does not ask what the field before it does", () => {
  for (const ref of ["e3", "e4"]) {
    assert.equal(besideOf(under("Start date"), ref), undefined);
    assert.equal(besideOf(under("Month"), ref), "Date of birth");
  }
});

void test("a hint between the question and the field is no part of the question", () => {
  for (const hint of ["Required", "مطلوب", "Select..."]) {
    const tree = ["- text: Bank", `- generic [ref=e1]: ${hint}`, "- textbox [ref=e2]"];
    assert.equal(besideOf(tree, "e2"), "Bank");
  }
  const hinted = ["- text: Required", '- textbox "Email" [ref=e1]'];
  assert.equal(besideOf(hinted, "e1"), undefined);
});

void test("a date or an expiry says only which part of the words beside it goes in the field", () => {
  for (const [group, name] of [
    ["Card", "Expiry"],
    ["Birth", "Date"],
    ["الميلاد", "التاريخ"],
  ] as const) {
    const tree = [`- text: ${group}`, `- text: ${name}`, `- textbox "${name}" [ref=e1]`];
    assert.equal(besideOf(tree, "e1"), `${group} ${name}`);
  }
});

void test("a part's own words stay beside the question it takes from the field before", () => {
  const tree = [
    "- text: Passport",
    '- combobox "Country" [ref=e1]',
    "- text: Number",
    "- textbox [ref=e2]",
  ];
  assert.equal(besideOf(tree, "e2"), "Passport Number");
});

void test("a button's words are no question, also when it shows others than its name", () => {
  const tree = [
    "- generic [ref=e1]: Passport number",
    "- generic [ref=e2]:",
    '  - button "What is this?" [ref=e3]: "?"',
    "  - textbox [ref=e4]",
  ];
  assert.equal(besideOf(tree, "e4"), "Passport number");
});

/** The words beside the button `ref`, when each button of `lists` opens a list. */
const besideButton = (
  lines: readonly string[],
  ref: string,
  lists: ReadonlyMap<string, boolean>,
): string | undefined => elementsOf(lines.join("\n"), lists).get(ref)?.beside;

void test("a button that opens a list carries the words beside it, up to the list before", () => {
  const tree = [
    "- generic [ref=e1]:",
    "  - generic [ref=e2]: Date of birth",
    '  - button "Month" [ref=e3]',
    '  - button "1990" [ref=e4]',
    '  - button "What is this?" [ref=e5]',
    "  - generic [ref=e6]: Season",
    '  - button "Choose one" [ref=e7]',
    '  - button "Help" [ref=e8]',
    "  - generic [ref=e9]: تاريخ الميلاد",
    '  - button "الشهر" [ref=e10]',
    '  - button "Country Testland" [ref=e11]',
  ];
  const lists = new Map([
    ["e3", false],
    ["e4", false],
    ["e7", false],
    ["e10", false],
    ["e11", true],
  ]);
  assert.equal(besideButton(tree, "e3", lists), "Date of birth");
  // What such a button shows may be its answer, so it asks what the one before it does.
  assert.equal(besideButton(tree, "e4", lists), "Date of birth");
  assert.equal(besideButton(tree, "e7", lists), "Season");
  assert.equal(besideButton(tree, "e10", lists), "تاريخ الميلاد");
  // The page names this one by a label of its own.
  assert.equal(besideButton(tree, "e11", lists), undefined);
  // A button that opens none asks nothing.
  assert.equal(besideButton(tree, "e8", lists), undefined);
  assert.equal(besideOf(tree, "e3"), undefined);
});

/** The words inside the element e1 of a read of `lines`, and whether only the person fills it. */
const inside = (...lines: readonly string[]) => {
  const seen = elementsOf(lines.join("\n")).get("e1");
  return { inside: seen?.inside, theirs: seen !== undefined && isPersonsField(seen) };
};

void test("a list with no name keeps the words inside it, and is the person's by them", () => {
  const list = "- combobox [ref=e1]:";
  assert.deepEqual(inside(list, '  - textbox "Open application" [ref=e2]', "- button [ref=e3]"), {
    inside: ["Open application"],
    theirs: false,
  });
  assert.deepEqual(inside("- combobox [ref=e1]: سنة الميلاد"), {
    inside: ["سنة الميلاد"],
    theirs: true,
  });
  const born = ['  - generic [ref=e2]: "Date of birth"', "  - listbox [ref=e3]:"];
  assert.deepEqual(inside(list, ...born, '    - option "1990" [ref=e4]'), {
    inside: ["Date of birth"],
    theirs: true,
  });
  // The read shows no words of a text box a page draws.
  assert.deepEqual(inside(list, "  - textbox [ref=e2]"), { inside: [], theirs: false });
  const arrow = ["  - textbox [ref=e2]", "  - generic [ref=e3]: ▾"];
  assert.deepEqual(inside(list, ...arrow), { inside: [], theirs: false });
  assert.deepEqual(inside("- combobox [ref=e1]"), { inside: undefined, theirs: false });
  assert.deepEqual(inside('- combobox "Trade" [ref=e1]:', "  - text: Oak"), {
    inside: undefined,
    theirs: false,
  });
});

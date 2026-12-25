// Words that mention an ID and head none of its parts: a job's title, a sentence, a line that says a
// name is as in a passport, and the Yes and No of a question (ARCHITECTURE §4.4). Made-up forms only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { block, drawn, field, heading, heldIn, label, title, yesNo } from "../read-lines.ts";

/** What a form shows, its lines, and the names of the fields and choices only the person fills. */
const CASES: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  [
    "a job title that names an ID over the form",
    [title("Passport office clerk"), ...drawn("Street", "Number", "Date")],
    [],
  ],
  [
    "a job title in a heading of the second level that asks for an ID",
    [
      heading("Delivery Driver (driving licence required)"),
      field("First name"),
      field("Start date"),
      field("Year"),
      heading("Passport"),
      field("Year"),
    ],
    ["Year"],
  ],
  [
    "a page's title that is an ID's",
    [title("Your passport details"), field("Surname"), field("Number"), field("Date")],
    ["Number", "Date"],
  ],
  [
    "a hint that a name is as in the passport, then a house and a day",
    [
      field("First name"),
      label("As shown in your passport"),
      ...drawn("Street", "Number", "Day", "Month", "Year"),
    ],
    [],
  ],
  [
    "the same hint, then what only an ID has",
    [field("First name"), label("As shown in your passport"), field("Series"), field("Issued by")],
    ["Series", "Issued by"],
  ],
  [
    "a name as in the passport and what the passport says",
    [label("Name as in passport and its number"), field("Name"), field("Number")],
    ["Number"],
  ],
  [
    "the same with the word for and written on the next one",
    [label("الاسم كما في جواز السفر ورقمه"), field("الاسم"), field("رقم")],
    ["رقم"],
  ],
  [
    "a name as in one of two documents, then a house",
    [label("Name as in passport and visa"), field("Name"), ...drawn("Street", "Number")],
    [],
  ],
  [
    "one document that isn't needed and one that is",
    [label("Visa not required and passport required."), field("Number"), field("Date")],
    ["Number", "Date"],
  ],
  [
    "one document that is needed and one that isn't",
    [label("Passport required and visa not required."), field("Number")],
    ["Number"],
  ],
  [
    "a request beside a denial that comes before what it denies",
    [label("We want your passport and we do not need your visa."), field("Number")],
    ["Number"],
  ],
  [
    "two documents that aren't needed, then a house",
    [label("Passport and visa not required."), ...drawn("Street", "Number")],
    [],
  ],
  [
    "the same with the denial first",
    [label("We do not need your passport and visa."), ...drawn("Street", "Number")],
    [],
  ],
  [
    "a denial and a sentence about something else",
    [label("We never ask for bank details and we reply soon."), ...drawn("Street", "Number")],
    [],
  ],
  [
    "a sentence that names bank details, then a house",
    [field("Email"), label("We never ask for bank details."), ...drawn("Street", "Number")],
    [],
  ],
  [
    "the same sentence in a language with no space between words",
    [field("メール"), label("パスポートの情報は不要です。"), ...drawn("住所", "番号")],
    [],
  ],
  [
    "a title in that language, which ends in the same mark",
    [field("メール"), label("パスポート。"), ...drawn("氏名", "番号")],
    ["番号"],
  ],
  [
    "a sentence that asks for the parts of an ID",
    [label("Please enter your passport details below."), field("Number"), field("Date")],
    ["Number", "Date"],
  ],
  [
    "a line over yes and no with no question mark, then a job",
    [label("Driving licence"), ...yesNo, field("Month"), field("Year")],
    [],
  ],
  [
    "an ID over an unlinked label that reads as no",
    [label("Passport"), label("No"), field(""), label("Date"), field("")],
    ["", ""],
  ],
  [
    "a yes in Portuguese that is a licence in Indonesian",
    [
      label("Tem carro?"),
      ...block("generic", ...block("generic", "- radio"), "- text: Sim"),
      ...block("generic", ...block("generic", "- radio"), "- text: Não"),
      field("Rua"),
      field("Número"),
    ],
    [],
  ],
  [
    "that licence over its number in Indonesian",
    [label("Punya mobil?"), '- radio "Ya"', '- radio "Tidak"', label("SIM"), field("Nomor")],
    ["Nomor"],
  ],
];

for (const [name, lines, held] of CASES)
  void test(`${name}: ${held.length === 0 ? "nothing is" : held.join(", ")} the person's`, () => {
    assert.deepEqual(heldIn(lines), held);
  });

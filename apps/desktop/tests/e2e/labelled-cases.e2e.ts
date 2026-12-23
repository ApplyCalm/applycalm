// Pages that hide a choice or a file field in an odd way, on a real Chromium tab: under a private
// question, in a group or a frame the read gives no ref, scrolled in either direction, or on a page
// that keeps its methods back, and what a tick of one leaves to the person.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { labelledCasesInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const GONE = { refused: "unknown_element" };
const DRIVE = 'checkbox "I can drive"';

const EXPECTED = {
  // The page's own words for the control ask for a date of birth, and its label does not. The person
  // has ticked January, which the read keeps to itself.
  private: { hidden: [], theirs: ['radio "January"', 'radio "February"'], tick: GONE },
  // A part of a private question is the person's by its group, wherever its label stands.
  groups: {
    hidden: ['checkbox "Mornings" < Your week', DRIVE],
    theirs: ['checkbox "Year" < Your age', 'checkbox "Number" < Passport', 'checkbox "No."'],
    ticks: [GONE, GONE, ACTED, ACTED, GONE],
  },
  // Playwright shows what a frame that takes no press holds, and nothing of one with no size.
  frame: ['radio "I drive"', 'radio "I walk"', DRIVE],
  bare: [DRIVE],
  sides: [
    ["First", "Middle", "Near", "Far", "Stuck"].map((name) => `checkbox "${name}"`),
    ["أول", "وسط", "قريب", "بعيد", "ثابت"].map((name) => `checkbox "${name}"`),
  ],
  keptBack: [
    { before: [DRIVE], tick: GONE, after: [] },
    { before: [DRIVE], tick: ACTED, after: [] },
  ],
  files: ['button "Upload resume here":', 'button "تحميل نموذج السيرة إرفاق السيرة الذاتية"'],
  // A field the page hides and one it shows say the types they take, and no other words of theirs.
  fileTypes: [
    'button "Upload resume here": - /accept: .pdf, image/*',
    'button "Cover letter": - /accept: .docx',
  ],
  // To the person a button that also sends sends, and the words before it tell nothing of it.
  sendingFiles: {
    "Resume Upload CV and apply": { refused: "not_a_file_field" },
    "إرفاق السيرة وتقديم الطلب": { refused: "not_a_file_field" },
    "Upload your CV to apply": ACTED,
    "Apply for Driver ارفع سيرتك الذاتية للتقديم": ACTED,
  },
  // A hidden choice between a question and its field leaves the field its question, and its value
  // hidden, whether the choice is the person's or not.
  parted: {
    hidden: ['checkbox "I have none"'],
    theirs: ['checkbox "Not yet"'],
    shown: ["[hidden]", "[hidden]"],
    types: [{ refused: "sensitive_field" }, { refused: "sensitive_field" }],
  },
  // What one frame's page breaks stays in that frame. One the guard cannot ask is the person's.
  broken: { hidden: [DRIVE, DRIVE], theirs: ['checkbox "I can swim"'] },
  throws: { hidden: [], theirs: [] },
  // Playwright leaves some controls with no size out of its tree, and none is shown twice.
  leftOut: {
    hidden: [
      'checkbox "Morning"',
      'checkbox "Evening"',
      'checkbox "Weekends" [disabled]',
      'checkbox "Holidays"',
      'checkbox "Nights"',
    ],
    theirs: ['checkbox "Rules":'],
  },
  // A label that is a choice itself is in the read as one, so the box in it is not shown again.
  ownControl: [["I agree", false]],
  moved: [true, false, false],
  renamed: { tick: { refused: "sensitive_field" }, after: [] },
  regrouped: { tick: { refused: "sensitive_field" }, after: [] },
  handles: [0, 0, 0],
  // The person has the tab from their press on, and the box they saw ticked stays so.
  takes: { tick: ACTED, persons: true, next: { refused: "persons_tab" } },
  chooser: { tick: ACTED, heard: ["Page.fileChooserOpened"], asked: [true, false] },
};
const MANY = Array.from({ length: 60 }, (_, at) =>
  ["One", "Two", "Three", "Four", "Five"].map((name) => `radio "${name}" < Question ${at + 1}`),
).flat();
// The commands to the browser that a first read of three hundred hidden choices takes at most, and
// one after it. The first asks of each choice whether it is the person's.
const MOST_COMMANDS = [9000, 4000];

const readSeen = Schema.decodeUnknownSync(
  Schema.StructWithRest(
    Schema.Struct({
      many: Schema.Array(
        Schema.Struct({ commands: Schema.Number, hidden: Schema.Array(Schema.String) }),
      ),
    }),
    [Schema.Record(Schema.String, Schema.Unknown)],
  ),
);

void test("odd pages that hide their choices are read right and ticked safely", LIMIT, async () => {
  const seen = await labelledCasesInHost(
    freshFolder("labelled-cases"),
    forms.pageUrl("labelled-cases"),
  );
  const { many, ...rest } = readSeen(seen);
  assert.deepEqual(rest, EXPECTED);
  for (const [at, most] of MOST_COMMANDS.entries()) {
    const read = many[at];
    assert.deepEqual(read?.hidden, MANY);
    assert.ok(read.commands <= most, `${read.commands} commands`);
  }
});

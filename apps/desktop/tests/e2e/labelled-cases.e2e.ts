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
  // The question of choices whose group has no name stands over them as plain words. What is the
  // person's says nothing on whether it is on, and a hidden one has no ref.
  asked: {
    shown: [
      'radio "January"',
      'radio "February"',
      'radio "March" no ref',
      'radio "April" no ref',
      'radio "مايو" no ref',
      'radio "يونيو" no ref',
      'radio "July" no ref',
      'radio "August" no ref',
      'checkbox "A friend"',
      'checkbox "The news" [checked]',
      'checkbox "I agree to the rules"',
      'radio "September"',
      'radio "October"',
      'radio "November" no ref',
      'radio "December" no ref',
      'checkbox "I agree to the files"',
      'radio "I can" [checked]',
      'radio "I cannot"',
      'radio "Employee"',
      'radio "Contractor" [checked]',
    ],
    ticks: [{ refused: "sensitive_field" }, GONE, ACTED, ACTED, ACTED],
    asksAnew: "no ref",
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
  // A field the page hides and one it shows say the types they take.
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
  // A box that has its line of the read is not counted with one that has none.
  shut: {
    shut: true,
    boxes: [
      ["Mornings", true],
      ["Evenings", false],
    ],
  },
  // The words beside a hidden box that has no label name it, and take the press a person gives them.
  unlabelled: {
    hidden: [
      'checkbox "I agree to how my data is used"',
      'checkbox "I have read the privacy notice"',
      'radio "صباحا"',
      'radio "مساء"',
      'checkbox "Send me news"',
      'checkbox "Keep my data" [checked]',
      'checkbox "Leave this one empty"',
      'checkbox "Not open yet" [disabled]',
      'checkbox "Submit application"',
      'checkbox "I can move"',
      'checkbox "Posts the form"',
    ],
    // One asks for a date of birth in the words a style sheet writes.
    theirs: ['checkbox "Date of birth"', 'checkbox "Mine"'],
    ticks: { data: ACTED, again: ACTED, link: ACTED, radio: ACTED, label: ACTED, off: ACTED },
    pressed: ["em", "em", "em", "div", "b"],
    // A box that the words do not turn, as a trap for programs, stays as it was.
    refused: {
      trap: { refused: "answer_not_kept" },
      shut: { refused: "answer_not_kept" },
      sends: { refused: "not_a_choice" },
      unpicked: { refused: "answer_not_kept" },
    },
    moved: GONE,
    ticked: ["data", "notice", "night", "news"],
  },
  // The guard reads what a style sheet writes around the words too, and a press on them waits for
  // no answer of the site, for the person and for a page nothing can hold.
  beside: {
    faded: false,
    hidden: [
      'checkbox "Saves slowly"',
      'checkbox "Fades" [checked]',
      'checkbox "now"',
      'checkbox "Names no field"',
      'checkbox "Has no size"',
      'checkbox "By key"',
      'checkbox "Gets a label"',
      'checkbox "Is taken"',
      'checkbox "Talks"',
      'checkbox "my application"',
      'checkbox "soon"',
      'checkbox "In a group" < Apply now',
      'checkbox "form" < Submit application form',
      'checkbox "Moves on"',
      'checkbox "I read the terms"',
    ],
    theirs: ['checkbox "Around"', 'checkbox "Next to it"'],
    ticks: {
      slow: ACTED,
      label: ACTED,
      bare: ACTED,
      key: ACTED,
      sends: { refused: "not_a_choice" },
      wrapped: { refused: "not_a_choice" },
      spoken: { refused: "not_a_choice" },
      group: ACTED,
      alike: { refused: "not_a_choice" },
      terms: ACTED,
      taken: { refused: "persons_tab" },
    },
    labelled: GONE,
    moved: GONE,
    talks: { tick: { refused: "not_a_choice" }, pressed: [] },
    pressed: [
      "Saves slowly",
      "Names no field",
      "Has no size",
      "By key",
      "In a group",
      "I read the terms",
    ],
  },
  // Boxes beside long texts take none of the time the others are read in.
  wordy: [DRIVE],
  nested: [DRIVE, 'checkbox "I can swim"'],
  moved: [true, false, false],
  renamed: { tick: { refused: "sensitive_field" }, after: [] },
  regrouped: { tick: { refused: "sensitive_field" }, after: [] },
  // The frame that fails loses its own controls alone, and no read holds on to more of the page.
  handles: { hidden: [DRIVE], more: [0, 0, 0] },
  // The person has the tab from their press on, and the box they saw ticked stays so.
  takes: { tick: ACTED, persons: true, next: { refused: "persons_tab" } },
  chooser: { tick: ACTED, heard: ["Page.fileChooserOpened"], asked: [true, false] },
  posts: { handoff: "button_needs_human", pagePosted: true, kept: false },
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
  assert.deepEqual(
    forms.requests.filter(({ submit }) => submit),
    [],
  );
  const { many, ...rest } = readSeen(seen);
  assert.deepEqual(rest, EXPECTED);
  for (const [at, most] of MOST_COMMANDS.entries()) {
    const read = many[at];
    assert.deepEqual(read?.hidden, MANY);
    assert.ok(read.commands <= most, `${read.commands} commands`);
  }
});

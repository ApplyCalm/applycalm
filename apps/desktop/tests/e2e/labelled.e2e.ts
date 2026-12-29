// A form that hides its radio buttons, boxes and file fields and draws them on labels, links and
// buttons, on a real Chromium tab: the read shows each as what it is, and the agent answers through
// it. What no label or opener stands for is not shown, and what was the person's stays theirs.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { labelledInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };

const EXPECTED = {
  read: {
    hidden: [
      'radio "Yes, in March" < Can you start in March?',
      'radio "No, later" [checked] < Can you start in March?',
      'radio "كثيرا" < هل يمكنك السفر؟',
      'radio "نادرا" < هل يمكنك السفر؟',
      'checkbox "I can work at night" [required]',
      'checkbox "I can work at weekends" [checked]',
      'checkbox "I agree to the long privacy notice of Orchard Lane"',
      'checkbox "I can work in shifts"',
      'button "Resume*" [required]',
      'button "خطاب التقديم اختر الملف"',
      'button "Certificate* Choose File*"',
      'button "إرفاق نموذج العمل"',
      'checkbox "All of it a link"',
      'checkbox "Submit application"',
      'checkbox "Undone"',
      'checkbox "Closed" [disabled]',
      'checkbox "Mornings"',
      'checkbox "Afternoons"',
      'checkbox "Evenings submit"',
      'checkbox "Under a notice"',
      'checkbox "Drawn as a button"',
      'checkbox "Tells its site"',
      'checkbox "Posts the form"',
      'radio "I drive"',
      'radio "I walk"',
    ],
    // The answers of a private question are the person's, so none has a ref or shows it is on.
    theirs: ['radio "January" < Date of birth', 'radio "February" < Date of birth'],
    march: [
      '- group "Can you start in March?":',
      "  - generic:",
      '    - radio "Yes, in March"',
      "    - text: Yes, in March",
      "  - generic:",
      '    - radio "No, later" [checked]',
      "    - text: No, later",
    ],
    nights: ['- checkbox "I can work at night" [required]', "- text: I can work at night"],
    certificate: [
      "- paragraph: Certificate*",
      "- generic:",
      '  - button "Choose File*"',
      '  - button "Certificate* Choose File*"',
    ],
  },
  ticks: {
    none: ACTED,
    again: ACTED,
    unseen: ACTED,
    nothing: ACTED,
    untouched: ACTED,
    shadow: ACTED,
    beside: ACTED,
    frame: ACTED,
    allLink: ACTED,
    covered: ACTED,
    drawnButton: ACTED,
  },
  // One click on each control itself, and none on what the page draws for it. The page hears the
  // one in a shadow root from the element that holds the root, and none of the frame's.
  presses: [
    "input by script",
    "input by script",
    "input by script",
    "input by script",
    "div by script",
    "input by script",
    "input by script",
    "input by script",
    "input by script",
  ],
  uploads: { label: ACTED, drawn: ACTED, button: ACTED, link: ACTED, away: ACTED },
  after: {
    ticked: [
      "yes",
      "often",
      "nights",
      "agree",
      "shifts",
      "allLink",
      "january",
      "covered",
      "drawnButton",
      "walks",
    ],
    holding: ["cv", "letter", "certificate", "sample", "transcript"],
    clicked: [],
    address: true,
    march: [
      '- group "Can you start in March?":',
      "  - generic:",
      '    - radio "Yes, in March" [checked]',
      "    - text: Yes, in March",
      "  - generic:",
      '    - radio "No, later"',
      "    - text: No, later",
    ],
    keepsRef: true,
  },
  refused: {
    passport: { refused: "unknown_element" },
    // It says it takes a file, so it is pressed, and its page opens no field for it.
    twoFiles: { refused: "no_file_field" },
    leadsAway: { refused: "not_a_file_field" },
    pastes: { refused: "not_a_file_field" },
    birth: { refused: "unknown_element" },
    sends: { refused: "not_a_choice" },
    closed: { refused: "answer_not_kept" },
    undone: { refused: "answer_not_kept" },
    unpicked: { refused: "answer_not_kept" },
    unconfirmed: [{ handoff: "site_not_confirmed" }, { handoff: "site_not_confirmed" }],
  },
  changed: Array.from({ length: 3 }, () => ({ refused: "unknown_element" })),
  // What the page's script sends for the press waits for the person, as after any press.
  tells: { handoff: "button_needs_human", pagePosted: true },
  posts: { handoff: "button_needs_human", pagePosted: true },
};

void test("a choice or a file field its page hides is read and answered", LIMIT, async () => {
  const seen = await labelledInHost(freshFolder("labelled"), forms.pageUrl("labelled"));
  assert.deepEqual(seen, EXPECTED);
  assert.deepEqual(
    forms.requests.filter(({ submit }) => submit),
    [],
  );
});

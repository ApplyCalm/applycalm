// Boxes and choices a page draws something over, on a real Chromium tab: one under its own label or
// drawing is ticked, with nothing over it pressed, and one under anything else is not.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { coveredInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const LATE = { failed: "Timeout 5000ms exceeded." };

const EXPECTED = {
  own: {
    "In town": [ACTED, ACTED, ACTED],
    "Yes, I do": ACTED,
    "Not yet": ACTED,
    الآن: ACTED,
    // The label holds a link, a submit button or a frame over the box, and none of them is pressed.
    "I read the rules": ACTED,
    "Linked rules": ACTED,
    "Send me offers": ACTED,
    "Framed terms": ACTED,
    // The page's own drawing, which no label holds.
    "Night shifts": ACTED,
    "Early shifts": ACTED,
    "Part one": ACTED,
    // The page puts the box off the window, and its label stands for it.
    Weekends: ACTED,
    الإجازات: ACTED,
    "Springs back": { refused: "answer_not_kept" },
  },
  // A person sees a button in what is drawn, as for a box the page hides, and a box in the last.
  sending: {
    "Submit application": { refused: "not_a_choice" },
    "إرسال الطلب": { refused: "not_a_choice" },
    News: { refused: "not_a_choice" },
    Updates: { refused: "not_a_choice" },
    "Send my form": { refused: "not_a_choice" },
    "Apply for more jobs": ACTED,
  },
  // What the page sends for the tick waits for the person, as after any press.
  tells: {
    answer: { handoff: "button_needs_human", pagePosted: true },
    sites: [new URL(forms.pageUrl("covered")).host],
  },
  others: {
    "Lent box": LATE,
    "Under a button": LATE,
    "Switched off": LATE,
    "Under the notice": LATE,
    // No label a person sees stands for a box off the window.
    Nowhere: LATE,
    "Leave this empty": LATE,
    "Behind a panel": LATE,
    "Part two": LATE,
  },
  kept: {
    on: [
      "town",
      "licence-no",
      "start-now",
      "rules",
      "linked",
      "sending",
      "framed",
      "drawn",
      "pictured",
      "away",
      "above",
      "plain",
      "tells",
    ],
    inside: [true, false],
    changed: [
      "town",
      "town",
      "town",
      "licence-yes",
      "licence-no",
      "start-now",
      "rules",
      "linked",
      "sending",
      "framed",
      "drawn",
      "pictured",
      "away",
      "above",
      "springs",
      "plain",
      "tells",
    ],
    notice: true,
    at: "/covered",
  },
};

void test(
  "a box its own label or drawing covers is ticked, and what else covers it stops the tick",
  LIMIT,
  async () => {
    const seen = await coveredInHost(freshFolder("covered"), forms.pageUrl("covered"));
    assert.deepEqual(seen, EXPECTED);
    assert.deepEqual(
      forms.requests.filter(({ submit, path }) => submit || path === "/links"),
      [],
    );
  },
);

// Questions an employer's own form answers with buttons, on a real Chromium tab with no playbook:
// the engine presses the ones that show an answer, and no other.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { ownFormInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };

/** The buttons the agent may not tick, and Next, which it may press. */
const REFUSED = {
  private: { refused: "sensitive_field" },
  privateBeside: { refused: "sensitive_field" },
  // "Select one" and another answer's label stand nearer than the private question.
  privatePastHow: { refused: "sensitive_field" },
  privatePastLabel: { refused: "sensitive_field" },
  // A label of the first button, whose words are its own, asks for both.
  privateLabel: { refused: "sensitive_field" },
  privateLabelled: { refused: "sensitive_field" },
  privateInLabel: { refused: "sensitive_field" },
  privateByInput: { refused: "sensitive_field" },
  // Another field stands between the question and the buttons, so what they ask is not known.
  pastField: { refused: "not_a_choice" },
  // Only labels that say each button's value again stand by them, and those ask nothing.
  unasked: { refused: "not_a_choice" },
  choicePastField: { refused: "sensitive_field" },
  // The page holds more words than the guard reads, so what it asks is not known.
  unread: { refused: "sensitive_field" },
  // A script's request shows as no form, so a button that may send is never pressed.
  alone: { refused: "not_a_choice" },
  sends: { refused: "not_a_choice" },
  noAnswer: { refused: "not_a_choice" },
  untyped: { refused: "not_a_choice" },
  submits: { refused: "not_a_choice" },
  linked: { refused: "acts_elsewhere" },
  // A click could clear the answer a tick keeps.
  clicked: { refused: "answer_button" },
  // Next goes a step on, and what its page then sends would wait (steps.e2e.ts).
  next: { acted: true },
  list: { refused: "drawn_list" },
  dead: { refused: "answer_not_kept" },
  unconfirmed: { handoff: "site_not_confirmed" },
};

void test(
  "a button that shows an answer is ticked on any site the person confirmed, and no other is pressed",
  LIMIT,
  async () => {
    const seen = await ownFormInHost(freshFolder("own-form"), forms.pageUrl("own-form"));
    assert.deepEqual(seen, {
      answered: {
        pair: ACTED,
        again: ACTED,
        radio: ACTED,
        slow: ACTED,
        box: ACTED,
        // Whether the person holds a passport asks for no number of it.
        held: ACTED,
        long: ACTED,
        grouped: ACTED,
        unlabelled: ACTED,
      },
      presses: ["Yes", "Two months", "Rarely", "", "Yes, I do", "", "I drive", "I cook"],
      chosen: [
        "Yes",
        "Two months",
        "Rarely",
        "I agree to the privacy notice",
        "Savings",
        "Yes, I do",
        "I have read the terms. I have r",
        "I drive",
        "I cook",
      ].map((words) => words.slice(0, 30)),
      cleared: [ACTED, ["Yes"]],
      refused: REFUSED,
      after: ["next", "dead"],
      renamed: { refused: "unknown_element" },
      // The page sent its form on the press, and the tab stopped it. It shows no answer.
      posts: { handoff: "button_needs_human", pagePosted: true, kept: false },
      // The page left on the press, and the button with it.
      leaves: { refused: "answer_not_kept" },
    });
    assert.deepEqual(
      forms.requests.filter(({ submit }) => submit),
      [],
    );
  },
);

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

void test(
  "a button that shows an answer is ticked on any site the person confirmed, and no other is pressed",
  LIMIT,
  async () => {
    const seen = await ownFormInHost(freshFolder("own-form"), forms.pageUrl("own-form"));
    assert.deepEqual(seen, {
      answered: { pair: ACTED, again: ACTED, radio: ACTED, slow: ACTED, box: ACTED },
      presses: ["Yes", "Two months", "Rarely", ""],
      chosen: ["Yes", "Two months", "Rarely", "I agree to the privacy notice", "Savings"],
      cleared: [ACTED, ["Yes"]],
      refused: {
        private: { refused: "sensitive_field" },
        noAnswer: { refused: "not_a_choice" },
        untyped: { refused: "not_a_choice" },
        submits: { refused: "not_a_choice" },
        // A click could clear the answer a tick keeps.
        clicked: { refused: "answer_button" },
        next: { handoff: "button_needs_human" },
        dead: { refused: "answer_not_kept" },
        unconfirmed: { handoff: "site_not_confirmed" },
      },
      after: ["dead"],
      renamed: { refused: "unknown_element" },
      // The page sent its form on the press, and the tab stopped it.
      posts: { handoff: "button_needs_human", pagePosted: true },
    });
    assert.deepEqual(
      forms.requests.filter(({ submit }) => submit),
      [],
    );
  },
);

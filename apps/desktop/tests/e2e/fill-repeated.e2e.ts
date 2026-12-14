// Fields of one name on the employer's form, in the real app (gap review of 2026-12-13, finding
// 16): two schools under Education, and a Yes in each of two questions, are four fields on the
// ready card, where they were two.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { handoff, read, tick, toFill, turnsIn, type, upload } from "./fill-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("repeated-fields");
// Made-up data only (AGENTS.md, rule 8). The profile holds Rana Example.
const READY = "I filled your name, both schools and two questions, and attached your CV.";
const FILL_TURN = {
  calls: [
    read,
    type("First name", "Rana"),
    type("School", "Harbor College"),
    type("School", "Lantern Institute", 1),
    tick("Yes"),
    tick("Yes", 1),
    // The folder's file named the long way, as the agent may: the card still names the CV.
    upload("Resume/CV", "./resume.pdf"),
    handoff("ready_to_submit", READY),
  ],
};

void test(
  "the ready card counts two fields of one name as two, and names the CV attached",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await appWith("fill-repeated", "en", turnsIn("en", FORM, [FILL_TURN]));
    try {
      await toFill(app.page, say, FORM);
      const ready = app.page.locator("article").filter({ hasText: say("ready.filled") });
      await shown(ready, { timeout: STEP_MS });
      // Five fields: the first name is the profile's, and the schools and both Yes are nothing it
      // names. None came from a saved answer or a card.
      assert.deepEqual(await ready.locator("dd").allTextContents(), ["5", "1", "0", "0"]);
      await shown(ready.getByText("resume.pdf"));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

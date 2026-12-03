// A choice whose page then sends its form to a new window, in the real app (ARCHITECTURE §4.5):
// the choice stays, the form never reaches the form server, and the agent hears that sending it
// is the person's. Claude chose this while the owner was away (Questions 32).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { choose, handoff, read, tabPage, toFill, turnsIn } from "./fill-steps.ts";
import { heard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

// The job link is the form's own page, so the tab is on it once the first turn ends.
const FORM = forms.pageUrl("choice-posts");
const LEFT = "I chose March as your start date. The page wants to send the form: send it yourself.";

const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});

void test(
  "a choice whose page sends its form to a new window stays, the form is not sent, and the agent hears that it is the person's",
  LIMIT,
  async () => {
    const turn = {
      calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
    };
    const app = await appWith("fill-posted", "en", turnsIn("en", FORM, [turn]));
    try {
      await toFill(app.page, messagesOf("en"), FORM, "handoff");
      const [chose, ...more] = heard(app.userData, "ac_browser_act");
      assert.deepEqual(more, []);
      const { message } = Schema.decodeUnknownSync(Refused)(chose).content[0].text;
      assert.match(message, /The choice is made/);
      assert.match(message, /new window/);
      assert.equal(await tabPage(app, FORM).locator("#start").inputValue(), "March");
      assert.deepEqual(
        forms.requests.filter((request) => request.submit),
        [],
      );
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});

// The question cards in the real app (PRD, Journey B step 7): the fill turn asks the person what
// the profile does not answer and ends on the card, the person answers and saves it, and the next
// fill turn types their answer, which it reads in the turn's task, and hands over a ready form.
// Claude chose these while the owner was away (Questions 15).
import assert from "node:assert/strict";
import { test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import {
  browserBar,
  handoff,
  read,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
  upload,
} from "./fill-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

const FORM = forms.pageUrl("greenhouse");
// Made-up data only (AGENTS.md, rule 8).
const WHY = "Why do you want to work at Orchard Lane?";
const DRAFT = "I have answered support questions about planning software for three years.";
const ANSWER = "Community gardens run on volunteers, and I like helping them get the tools right.";
const READY = "I filled the form with your answer and attached your CV. Read it, then submit.";

/** The fill turn that fills what the profile answers, finds no saved answer, and asks. */
const ASK_TURN = {
  calls: [
    read,
    { name: "ac_profile_get", arguments: {} },
    type("First name *", "Rana"),
    type("Last name *", "Example"),
    type("Email *", "rana@example.com"),
    upload("Resume/CV *", "resume.pdf"),
    { name: "ac_qa_lookup", arguments: { question: WHY } },
    { name: "ac_ask_user", arguments: { question: WHY, draft: DRAFT } },
  ],
};
/** The fill turn after the answer: it types the answer its task holds, and hands over. */
const ANSWERED_TURN = {
  calls: [
    read,
    type("Why do you want to work at Orchard Lane? *", { answerOf: WHY }),
    handoff("ready_to_submit", READY),
  ],
};

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, the agent asks what the profile does not answer, and types the person's answer once they send it`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASK_TURN, ANSWERED_TURN]);
      const app = await appWith(`questions-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFill(page, say, FORM);
        const card = page.locator("article").filter({ hasText: say("question.title") });
        await card.getByText(WHY).waitFor({ timeout: STEP_MS });
        const answer = card.getByRole("textbox", { name: say("question.answer") });
        assert.equal(await answer.inputValue(), DRAFT);
        await untilEnded(page, "ended");
        // The application waits on the person's answer, and no fill is due before it.
        const [waiting] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(waiting?.status, "needsYou");
        const bar = browserBar(page);
        assert.equal(await bar.getByRole("button", { name: say("browser.handBack") }).count(), 0);
        const header = page.locator("header");
        await header.getByRole("button", { name: say("workspace.goToQuestion") }).click();
        await page.waitForFunction(() => document.activeElement instanceof HTMLTextAreaElement);
        await answer.fill(ANSWER);
        await card.getByRole("checkbox", { name: say("question.save") }).click();
        await card.getByRole("button", { name: say("question.send") }).click();
        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await ready.waitFor({ timeout: STEP_MS });
        // Four fields once each, three of them the profile's facts, and the person's answer.
        const shown = (value: number) => new Intl.NumberFormat(language).format(value);
        assert.deepEqual(await ready.locator("dd").allTextContents(), [4, 3, 0, 1].map(shown));
        await card.getByText(ANSWER).waitFor();
        await card.getByText(say("question.saved")).waitFor();
        await untilEnded(page, "ended");
        const tab = tabPage(app, FORM);
        assert.equal(await tab.locator("#question_why").inputValue(), ANSWER);
        const [application] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(application?.status, "ready");
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});

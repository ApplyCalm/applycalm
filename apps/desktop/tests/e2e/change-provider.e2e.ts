// An application that changes from one provider to another in the middle (ARCHITECTURE §3.7), in
// the real app: Codex reads the posting and asks a question, the person picks Claude Code, and its
// turn gets the record, the person's answer and every message. The agents are scripted, and Claude
// Code is a stand-in that calls no AI.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts change-provider
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { turnsIn, SUMMARY, tabPage, untilEnded } from "./fill-steps.ts";
import { attachmentShot, fitCard } from "./fit-steps.ts";
import { connected, toFitTurn } from "./helper-steps.ts";
import { JOB, send, toldData } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/change-provider");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** What a fill turn's task holds of the application, which any provider's agent starts from. */
const Told = Schema.fromJsonString(
  Schema.Struct({
    job: Schema.Struct({ company: Schema.String, role: Schema.String }),
    form: Schema.String,
    cv: Schema.String,
    answers: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })),
    messages: Schema.Array(Schema.String),
    newMessages: Schema.Array(Schema.String),
  }),
);

// Made-up data only (AGENTS.md, rule 8).
const WORDS = {
  en: { early: "I can start in March.", late: "Keep every answer short." },
  ar: { early: "يمكنني أن أبدأ في مارس.", late: "اجعل كل إجابة قصيرة." },
} as const;

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, an application that moves from Codex to Claude Code goes on from its record, answers and messages`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const { early, late } = WORDS[language];
      const app = await connected(
        `change-provider-${language}`,
        { language, appearance: "light" },
        turnsIn(language, FORM, [ASK_TURN, ANSWERED_TURN]),
      );
      try {
        const { page, userData } = app;
        await toFitTurn(page, say, FORM, FORM);
        const fit = await fitCard(page, say);
        await send(page, say, early);
        await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
        await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
        const feed = page.locator("[data-part=feed]");
        await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
        const card = page.locator("article").filter({ hasText: say("question.title") });
        await shown(card.getByText(WHY), { timeout: STEP_MS });
        await untilEnded(page, "ended");

        await page.locator("[data-part=agent-picker]").click();
        const popup = page.locator("[data-part=agent-popup]");
        await popup.getByRole("option").filter({ hasText: "Opus" }).click();
        await shown(page.locator("[data-part=agent-picker]").filter({ hasText: "Claude Code" }));
        await page.keyboard.press("Escape");
        await shown(popup, { state: "hidden" });
        await send(page, say, late);
        await card.getByRole("textbox", { name: say("question.answer") }).fill(ANSWER);
        await card.getByRole("button", { name: say("question.send") }).click();
        await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
          timeout: STEP_MS,
        });

        const changed = page.locator("[data-part=agent-changed]");
        await shown(changed.getByText("Claude Code"));
        assert.equal(await changed.count(), 1);
        await attachmentShot(page, join(shots, `${language}-changed.png`));
        const read = Schema.decodeUnknownSync(Told);
        const [codex, claude] = toldData(userData)
          .slice(-2)
          .map((told) => read(told));
        assert.deepEqual([codex?.messages, codex?.newMessages, codex?.answers], [[early], [], []]);
        assert.ok(claude);
        assert.deepEqual(
          [claude.job.company, claude.job.role, claude.form, claude.cv],
          [JOB.company, JOB.role, FORM, codex?.cv],
        );
        assert.deepEqual(claude.answers, [{ question: WHY, answer: ANSWER }]);
        assert.deepEqual([claude.messages, claude.newMessages], [[early, late], [late]]);

        // The answer went into the form the first provider had begun, and nobody sent it.
        const tab = tabPage(app, FORM);
        assert.equal(await tab.locator("#question_why").inputValue(), ANSWER);
        assert.equal(await tab.locator("#first_name").inputValue(), "Rana");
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

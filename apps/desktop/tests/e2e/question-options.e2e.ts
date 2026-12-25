// The question card's options in the real app: the fill turn asks with the options the form's list
// offers, the person presses one or types their own answer, and the next turn selects it.
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { choose, handoff, read, tabPage, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { side, sideButton, sideNamed } from "./side-chat-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("greenhouse");
const shots = join(dirname(fileURLToPath(import.meta.url)), "../../dist/e2e/question-options");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const WORK = "Are you legally authorised to work in the country where you would work?";
const HEARD = {
  en: {
    question: "How did you first hear about Orchard Lane?",
    options: [
      "LinkedIn",
      "A friend or someone who works at Orchard Lane",
      "One of our community gardens, open days or planting workshops for new volunteers",
      "Other",
    ],
    draft: "LinkedIn",
    own: "At the spring plant market",
  },
  ar: {
    question: "كيف سمعت عن Orchard Lane أول مرة؟",
    options: [
      "LinkedIn",
      "من صديق أو من شخص يعمل في Orchard Lane",
      "من إحدى حدائقنا المجتمعية أو أيامنا المفتوحة أو ورش الزراعة للمتطوعين الجدد",
      "غير ذلك",
    ],
    draft: "LinkedIn",
    own: "في سوق النباتات الربيعي",
  },
};
const ask = (question: object) => ({ name: "ac_ask_user", arguments: question });

/** The header leads out of a side chat to the question, so the chat's own line has no button. */
async function toQuestion(page: Page, say: Say): Promise<void> {
  await sideButton(page).click();
  await shown(side(page).getByText(say("side.waits"), { exact: true }));
  assert.equal(await sideNamed(page, say, "side.show").count(), 0);
  await page
    .locator("header")
    .getByRole("button", { name: say("workspace.goToQuestion") })
    .click();
  await shownWhen(page, () => document.activeElement?.hasAttribute("data-choice") === true);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a press on one of the form's options answers with it, and the person can type their own`,
    LIMIT,
    async () => {
      const { own, ...heard } = HEARD[language];
      const turns = turnsIn(language, FORM, [
        { calls: [read, ask({ question: WORK, options: ["Yes", "No"] }), ask(heard)] },
        {
          calls: [
            read,
            choose(`${WORK} *`, { answerOf: WORK }),
            handoff("ready_to_submit", "I filled the form. Read it, then submit."),
          ],
        },
      ]);
      const theme = language === "en" ? "light" : "dark";
      const app = await appWith(`question-options-${language}`, language, turns, theme);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFill(page, say, FORM, "question");
        const work = page.locator("article").filter({ hasText: WORK });
        const second = page.locator("article").filter({ hasText: heard.question });
        await shown(second, { timeout: STEP_MS });
        await untilEnded(page, "ended");
        await toQuestion(page, say);
        await attachmentShot(page, join(shots, `${language}-short.png`));
        // The agent's draft names an option, so that one is marked and the field stays empty.
        const pressed = second.getByRole("button", { pressed: true });
        assert.deepEqual(await pressed.allTextContents(), [heard.draft]);
        const other = second.getByRole("textbox", { name: say("question.other") });
        assert.equal(await other.inputValue(), "");
        await second.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `${language}-long.png`));
        await other.fill(own);
        assert.equal(await pressed.count(), 0);
        await second.getByRole("button", { name: say("question.send") }).click();
        await shown(second.getByText(own));
        await work.getByRole("button", { name: "No", exact: true }).click();
        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await shown(ready, { timeout: STEP_MS });
        await untilEnded(page, "ended");
        const applications = join(app.userData, "workspace", "applications");
        const [dir = ""] = readdirSync(applications);
        assert.deepEqual(
          JSON.parse(readFileSync(join(applications, dir, "answers.json"), "utf8")),
          [
            { question: WORK, answer: "No" },
            { question: heard.question, answer: own },
          ],
        );
        assert.equal(await tabPage(app, FORM).locator("#question_authorized").inputValue(), "0");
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

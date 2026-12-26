// Saved answers in the real app (PRD, Screens: "Searchable, editable, deletable"): the person saves
// two answers on question cards, finds one by every word of a search, changes one, and removes
// both, each after Remove asks. Claude chose these while the owner was away (Questions 17).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("greenhouse");

// Made-up data only (AGENTS.md, rule 8).
const START = "When could you start?";
const FROM = "From 1 March.";
const EDITED = { en: "From 1 February, or sooner.", ar: "من أول فبراير، أو قبله." } as const;

/** The fill turn that asks the person two questions, both of which they may save. */
const ASK_TWO_TURN = {
  calls: [...ASK_TURN.calls, { name: "ac_ask_user", arguments: { question: START } }],
};

/** Answers the card that asks `question` with `text`, saved for later applications. */
async function answerSaving(page: Page, say: Say, question: string, text: string) {
  const card = page.locator("article").filter({ hasText: question });
  await shown(card.getByText(question).first(), { timeout: STEP_MS });
  await card.getByRole("textbox", { name: say("question.answer") }).fill(text);
  await card.getByRole("checkbox", { name: say("question.save") }).click();
  await card.getByRole("button", { name: say("question.send") }).click();
  await shown(card.getByText(say("question.saved")), { timeout: STEP_MS });
}

/** Scrolls the feed until the card's Send is just under its foot, with the answer's field in view. */
async function hideSend(card: Locator, say: Say) {
  await card.getByRole("button", { name: say("question.send") }).evaluate((send) => {
    const feed = send.closest("[data-part=feed]");
    if (feed === null) throw new Error("The card is in no feed");
    const foot = feed.getBoundingClientRect().top + feed.clientTop + feed.clientHeight;
    feed.scrollTop -= Math.ceil(foot - send.getBoundingClientRect().top);
  });
  const field = await card
    .getByRole("textbox", { name: say("question.answer") })
    .evaluate((box) => {
      const view = box.closest("[data-part=feed]")?.getBoundingClientRect();
      return view !== undefined && box.getBoundingClientRect().top < view.bottom;
    });
  assert.ok(field, "the field of the answer must still show");
}

/**
 * The header's way to `question` is outlined only while the question's Send shows, as that is the
 * filled button then. It has one width both ways, as a change could wrap the header and hide Send.
 */
async function wayTo(page: Page, say: Say, question: string) {
  const card = page.locator("article").filter({ hasText: question });
  const way = page.locator("header").getByRole("button", { name: say("workspace.goToQuestion") });
  const fold = card.getByRole("heading").getByRole("button");
  const send = card.getByRole("button", { name: say("question.send") });
  await send.scrollIntoViewIfNeeded();
  await shown(way.and(page.locator(":not(.bg-action)")));
  const width = () => way.evaluate((button) => button.getBoundingClientRect().width);
  const outlined = await width();
  await hideSend(card, say);
  await shown(way.and(page.locator(".bg-action")));
  assert.equal(await width(), outlined);
  await send.scrollIntoViewIfNeeded();
  await shown(way.and(page.locator(":not(.bg-action)")));
  await fold.click();
  await shown(way.and(page.locator(".bg-action")));
  await fold.click();
  await shown(way.and(page.locator(":not(.bg-action)")));
}

/** The questions of the rows Saved answers shows, top to bottom. */
const questionsShown = (page: Page) =>
  page
    .locator("main ul > li")
    .evaluateAll((rows) => rows.map((row) => row.querySelector("p")?.textContent ?? ""));

/** Searches the two saved answers: the last saved comes first, and a second word narrows. */
async function searchBoth(page: Page, say: Say) {
  const search = page.getByRole("searchbox", { name: say("answers.search") });
  await shown(search, { timeout: STEP_MS });
  assert.deepEqual(await questionsShown(page), [START, WHY]);
  // Each word must be in the question or the answer.
  await search.fill("work");
  assert.deepEqual(await questionsShown(page), [WHY]);
  await search.fill("work march");
  await shown(page.getByRole("main").getByRole("status"));
  assert.deepEqual(await questionsShown(page), []);
  await search.press("Escape");
  assert.deepEqual(await questionsShown(page), [START, WHY]);
}

/** Edits the answer to START: an empty answer is refused, and `text` is kept. */
async function editStart(page: Page, say: Say, text: string) {
  await page.getByRole("link", { name: say("answers.edit", { question: START }) }).click();
  const answer = page.getByRole("textbox", { name: say("answers.answer") });
  assert.equal(await answer.inputValue(), FROM);
  await answer.fill("  ");
  await page.getByRole("button", { name: say("answers.save") }).click();
  await shown(page.getByText(say("form.required"), { exact: true }));
  await answer.fill(text);
  await page.getByRole("button", { name: say("answers.save") }).click();
  const edited = page.locator("main ul > li").filter({ hasText: START });
  await shown(edited.getByText(text, { exact: true }), { timeout: STEP_MS });
}

/** Opens the form of the answer to `question`, and removes it after the dialog asks. */
async function removeAnswer(page: Page, say: Say, question: string) {
  await page.getByRole("link", { name: say("answers.edit", { question }) }).click();
  await page.getByRole("button", { name: say("answers.remove") }).click();
  const dialog = page.getByRole("alertdialog", { name: say("answers.removeTitle") });
  await dialog.getByRole("button", { name: say("remove.confirm") }).click();
  await shown(
    page
      .getByRole("searchbox", { name: say("answers.search") })
      .or(page.getByText(say("answers.none"))),
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, answers saved on question cards are found, changed and removed on Saved answers`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASK_TWO_TURN, ANSWERED_TURN]);
      const app = await appWith(`answers-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await toFill(page, say, FORM);
        await answerSaving(page, say, WHY, ANSWER);
        await wayTo(page, say, START);
        await answerSaving(page, say, START, FROM);
        await shown(page.locator("article").filter({ hasText: say("ready.filled") }), {
          timeout: STEP_MS,
        });
        await untilEnded(page, "ended");
        // The sidebar shows at a size where the Workspace leaves room for it, as a person sees it.
        await setPageSize(page, { width: 1280, height: 800 });
        await page
          .locator("[data-part=sidebar]")
          .getByRole("link", { name: say("frame.answers") })
          .click();
        await searchBoth(page, say);
        await editStart(page, say, EDITED[language]);
        const row = page.locator("main ul > li").filter({ hasText: START });
        assert.equal(
          await row.getByText(EDITED[language], { exact: true }).getAttribute("lang"),
          language,
        );
        const kept = await page.evaluate(() => window.applycalm.listSavedAnswers());
        assert.deepEqual(
          kept.map((each) => [each.question, each.answer, each.language]),
          [
            [START, EDITED[language], language],
            [WHY, ANSWER, "en"],
          ],
        );
        await removeAnswer(page, say, WHY);
        assert.deepEqual(await questionsShown(page), [START]);
        await removeAnswer(page, say, START);
        await shown(page.getByText(say("answers.none"), { exact: true }));
        assert.deepEqual(await page.evaluate(() => window.applycalm.listSavedAnswers()), []);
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

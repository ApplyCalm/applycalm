// A form a page sends during a fill turn, in the real app (ARCHITECTURE §4.4): ApplyCalm holds it,
// and its line in the feed offers Send it, which sends that same form once, as the owner chose on
// 2026-12-04. Hand back, or the next fill turn, drops it unsent. The act's own answer is best
// effort, so it is not checked.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { browserBar, choose, handoff, read, tabPage, toFill, turnsIn } from "./fill-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

// The job link is the form's own page, whose script sends the form once a start date is chosen.
const FORM = forms.pageUrl("choice-posts-here");
const SITE = new URL(FORM).host;
const LEFT = "I chose March as your start date. The page wants to send the form: send it yourself.";
const AGAIN = "Nothing more to fill. Press Send on the form when you are ready.";
const CHOICE_TURN = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
};
const NEXT_TURN = { calls: [read, handoff("button_needs_human", AGAIN)] };
// Made-up data only (AGENTS.md, rule 8).
const WHEN = "When could you start at Orchard Lane?";
const ASKS_TURN = {
  calls: [
    read,
    choose("Start date", "March"),
    { name: "ac_ask_user", arguments: { question: WHEN, draft: "In March." } },
  ],
};

// The form server serves every test of this file, so each counts the forms sent since it began.
const sent = () => forms.requests.filter((request) => request.submit).length;

/** The card of the form the page tried to send, once the feed shows it. */
async function heldCard(page: Page, say: Say) {
  const card = page.getByRole("article").filter({ hasText: say("feed.held", { site: SITE }) });
  await card.waitFor({ timeout: STEP_MS });
  return card;
}

void test(
  "in en, a form the page sends after the agent's choice is held, and Send it sends that form once",
  LIMIT,
  async () => {
    const app = await appWith("held-send", "en", turnsIn("en", FORM, [CHOICE_TURN]));
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "handoff");
      const card = await heldCard(app.page, say);
      // Chromium holds every read of a tab while it holds a form (§4.4), so only the feed is read.
      assert.equal(sent(), before);
      await card.getByRole("button", { name: say("feed.sendIt") }).click();
      await app.page.getByText(say("feed.heldSent", { site: SITE })).waitFor({ timeout: STEP_MS });
      assert.equal(sent(), before + 1);
      assert.equal(await card.count(), 0, "the card gives way to its line");
    } finally {
      await app.close();
    }
  },
);

void test(
  "in ar, Hand back drops the held form: its line says not sent, the site gets nothing, and the fill goes on",
  LIMIT,
  async () => {
    const turns = turnsIn("ar", FORM, [CHOICE_TURN, NEXT_TURN]);
    const app = await appWith("held-hand-back-ar", "ar", turns);
    const say = messagesOf("ar");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "handoff");
      const card = await heldCard(app.page, say);
      await browserBar(app.page)
        .getByRole("button", { name: say("browser.handBack") })
        .click();
      await app.page
        .getByText(say("feed.heldNotSent", { site: SITE }))
        .waitFor({ timeout: STEP_MS });
      await app.page.getByText(AGAIN).waitFor({ timeout: STEP_MS });
      assert.equal(await card.count(), 0, "the card gives way to its line");
      assert.equal(sent(), before);
      // The form dropped, the tab reads again.
      assert.equal(await tabPage(app, FORM).locator("#start").inputValue(), "March");
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, the fill turn an answer starts drops the held form: its line says not sent, and the site gets nothing",
  LIMIT,
  async () => {
    const turns = turnsIn("en", FORM, [ASKS_TURN, NEXT_TURN]);
    const app = await appWith("held-next-turn", "en", turns);
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "question");
      const card = await heldCard(app.page, say);
      // No Hand back: the answer alone starts the next fill turn.
      const question = app.page.locator("article").filter({ hasText: say("question.title") });
      await question.getByRole("textbox", { name: say("question.answer") }).fill("In March.");
      await question.getByRole("button", { name: say("question.send") }).click();
      await app.page
        .getByText(say("feed.heldNotSent", { site: SITE }))
        .waitFor({ timeout: STEP_MS });
      await app.page.getByText(AGAIN).waitFor({ timeout: STEP_MS });
      assert.equal(await card.count(), 0, "the card gives way to its line");
      assert.equal(sent(), before);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});

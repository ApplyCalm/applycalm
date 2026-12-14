// What the person wrote or chose on a card and has not sent, in the real app (gap review of
// 2026-12-13, finding 24): an answer's words and its Save, and the CV changes they dropped, are
// there after they leave the application and come back, with the pictures in the message box.
import assert from "node:assert/strict";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { boxOf, boxReads, openNew, openRow } from "./draft-steps.ts";
import { appWith, FIT_TURN, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import { toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { firstTurnCalls, runsShown, shownId, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { drawnPng, feedPictures, holds, pick, png } from "./picture-steps.ts";
import { ANSWER, ANSWERED_TURN, ASK_TURN, WHY } from "./question-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Made-up data only (AGENTS.md, rule 8).
const FORM = forms.pageUrl("greenhouse");
const say = messagesOf("en");

void test(
  "an answer written and Save ticked on a question card are there after a switch, and go with Send",
  LIMIT,
  async () => {
    const app = await appWith(
      "drafts-answer",
      "en",
      turnsIn("en", FORM, [ASK_TURN, ANSWERED_TURN]),
    );
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      const card = page.locator("article").filter({ hasText: say("question.title") });
      await shown(card.getByText(WHY), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      const answer = card.getByRole("textbox", { name: say("question.answer") });
      const save = card.getByRole("checkbox", { name: say("question.save") });
      await answer.fill(ANSWER);
      await save.click();
      const id = shownId(page);
      await openNew(page, say);
      await boxReads(page, "");
      await openRow(page, id);
      await shown(card.getByText(WHY), { timeout: STEP_MS });
      assert.equal(await answer.inputValue(), ANSWER);
      assert.equal(await save.isChecked(), true);
      await card.getByRole("button", { name: say("question.send") }).click();
      await shown(card.getByText(ANSWER), { timeout: STEP_MS });
      await shown(card.getByText(say("question.saved")));
    } finally {
      await app.close();
    }
  },
);

void test(
  "an answer whose save failed is still on its card, and the next Send sends the words it shows",
  LIMIT,
  async () => {
    const turns = turnsIn("en", FORM, [ASK_TURN, ANSWERED_TURN]);
    const app = await appWith("drafts-answer-failed", "en", turns);
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      const card = page.locator("article").filter({ hasText: say("question.title") });
      await shown(card.getByText(WHY), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      const answer = card.getByRole("textbox", { name: say("question.answer") });
      await answer.fill(ANSWER);
      // Another connection holds the store's write lock, so the app's write of the answer fails
      // once its wait for the lock runs out, as in drafts.e2e.ts.
      const store = new DatabaseSync(join(app.userData, "workspace", DATABASE_FILE));
      store.exec("PRAGMA busy_timeout = 5000");
      store.exec("BEGIN IMMEDIATE");
      try {
        const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
        await card.getByRole("button", { name: say("question.send") }).click();
        await failed;
      } finally {
        store.exec("ROLLBACK");
        store.close();
      }
      assert.equal(await answer.inputValue(), ANSWER);
      await card.getByRole("button", { name: say("question.send") }).click();
      await shown(answer, { state: "detached", timeout: STEP_MS });
      await shown(card.getByText(ANSWER), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

/** The changes the tailoring turn keeps: a new summary, the skills' new order, a line rewritten. */
const CHANGES = [
  { kind: "replace_summary", text: "Frontend engineer who builds map renderers.", cites: [1] },
  { kind: "reorder_skills", skills: ["WebGL", "TypeScript"], cites: [1] },
  {
    kind: "rewrite_bullet",
    entry: 1,
    bullet: 0,
    text: "Built the WebGL map renderer.",
    cites: [1],
  },
];
const TAILORING = {
  calls: [{ name: "ac_resume_propose_diff", arguments: { patches: CHANGES } }],
};
const MESSAGE = "Here is the form I mean.";

/** The skills' switch on the card, which its line describes: the order before, then the new. */
const skillsSwitch = (page: Page) =>
  page.getByRole("switch", { description: /WebGL · TypeScript$/ }).last();

async function toCvCard(page: Page, sayIn: Say): Promise<void> {
  await importCvs(page);
  const fit = await toFitCard(page, sayIn, { link: forms.pageUrl("employer"), form: FORM });
  await fit.getByRole("button", { name: sayIn("fit.tailor") }).click({ timeout: STEP_MS });
  await untilKind(page, "tailor");
  await shown(skillsSwitch(page), { timeout: STEP_MS });
}

void test(
  "a CV change dropped and the box's words and picture are there after a switch, and go with Approve CV and Send",
  LIMIT,
  async () => {
    const turns = [importTurn("en"), { calls: firstTurnCalls(FORM) }, FIT_TURN, TAILORING];
    // Approve CV starts a fill turn, which fills nothing here.
    const app = await appWith("drafts-cv", "en", [...turns, { calls: [] }]);
    try {
      const { page } = app;
      await toCvCard(page, say);
      await skillsSwitch(page).click();
      const box = boxOf(page, say);
      await box.fill(MESSAGE);
      await pick(page, [png("form.png", await drawnPng(page, "Made-up form"))]);
      await holds(page, say, 1);
      const id = shownId(page);
      await openNew(page, say);
      await boxReads(page, "");
      await openRow(page, id);
      await boxReads(page, MESSAGE);
      await holds(page, say, 1);
      await shown(skillsSwitch(page), { timeout: STEP_MS });
      assert.equal(await skillsSwitch(page).isChecked(), false);
      await page
        .locator("header")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await shown(page.getByText(say("cv.dropped"), { exact: true }), { timeout: STEP_MS });
      const approved = (await runsShown(page))
        .flatMap((run) => run.events)
        .find((event) => event.kind === "tailorApproved");
      assert.deepEqual(approved?.kind === "tailorApproved" ? approved.kept : [], [0, 2]);
      await box.press("Enter");
      const sent = page.locator('[data-from="person"]').getByText(MESSAGE, { exact: true });
      await shown(sent, { timeout: STEP_MS });
      await shown(page.locator("[data-part=pictures] img").first(), { timeout: STEP_MS });
      assert.deepEqual(await feedPictures(page), [[{ name: "form.png", drawn: true }]]);
      await boxReads(page, "");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

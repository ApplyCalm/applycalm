// What the person wrote or chose on a card and has not sent, in the real app (gap review of
// 2026-12-13, finding 24): an answer's words and its Save, a Yes or No's Save, and the CV changes
// they dropped, are there after they leave the application and come back, with the pictures in the
// message box. A line about pictures that no longer holds does not come back with them.
import assert from "node:assert/strict";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { boxOf, boxReads, openNew, openRow } from "./draft-steps.ts";
import { appWith, FIT_TURN, fitCard, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import { toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { firstTurnCalls, runsShown, send, shownId, siteCard, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { drawnPng, drop, feedPictures, holds, pick, png, refusal } from "./picture-steps.ts";
import {
  AFTER_HELD_TURN,
  ANSWER,
  ANSWERED_TURN,
  ASK_TURN,
  HELD,
  HELD_TURN,
  WHY,
} from "./question-steps.ts";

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
  "Save ticked on a Yes or No question is there after a switch, and goes with the choice",
  LIMIT,
  async () => {
    const turns = turnsIn("en", FORM, [HELD_TURN, AFTER_HELD_TURN]);
    const app = await appWith("drafts-held", "en", turns);
    try {
      const { page } = app;
      await toFill(page, say, FORM);
      const card = page.locator("article").filter({ hasText: say("question.title") });
      await shown(card.getByText(HELD), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      const save = card.getByRole("checkbox", { name: say("question.save") });
      await save.click();
      const id = shownId(page);
      await openNew(page, say);
      await boxReads(page, "");
      await openRow(page, id);
      await shown(card.getByText(HELD), { timeout: STEP_MS });
      assert.equal(await save.isChecked(), true);
      await card.getByRole("button", { name: say("question.yes"), exact: true }).click();
      await shown(card.getByText(say("question.saved")), { timeout: STEP_MS });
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
      // The store refuses the app's write of the answer, as a full disk would (drafts.e2e.ts).
      const store = new DatabaseSync(join(app.userData, "workspace", DATABASE_FILE));
      store.exec("PRAGMA busy_timeout = 5000");
      store.exec(`CREATE TRIGGER refuse_answer BEFORE UPDATE OF events_json ON agent_runs
                  BEGIN SELECT RAISE(ABORT, 'Cannot save the answer'); END`);
      try {
        const failed = page.waitForEvent("pageerror", { timeout: STEP_MS });
        await card.getByRole("button", { name: say("question.send") }).click();
        await failed;
      } finally {
        store.exec("DROP TRIGGER refuse_answer");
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
        .locator("[data-part=feed]")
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

/** From now on, keeps each line the box shows of why a picture was not attached, for the test. */
async function watchRefusals(page: Page): Promise<() => Promise<unknown>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { refusalsSeen: seen });
    new MutationObserver(() => {
      const line = document.querySelector("[data-part=attach-refused]")?.textContent ?? "";
      if (line !== "") seen.push(line);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  return () => page.evaluate(() => Reflect.get(window, "refusalsSeen"));
}

void test(
  "the line that said the box takes no picture yet does not come back after the site is confirmed and the person leaves",
  LIMIT,
  async () => {
    const turns = [importTurn("en"), { calls: firstTurnCalls(FORM) }, FIT_TURN];
    const app = await appWith("drafts-early", "en", turns);
    try {
      const { page } = app;
      await importCvs(page);
      await send(page, say, forms.pageUrl("employer"));
      const site = await siteCard(page, say, FORM);
      await drop(page, png("early.png", await drawnPng(page, "Made-up form")));
      await refusal(page, say("composer.refused.early"));
      await site.getByRole("button", { name: say("site.confirm") }).click();
      await fitCard(page, say);
      const id = shownId(page);
      await openNew(page, say);
      await boxReads(page, "");
      const refusals = await watchRefusals(page);
      await openRow(page, id);
      await fitCard(page, say);
      await shown(page.getByText(say("composer.toProviderWithPictures"), { exact: true }));
      assert.deepEqual(await refusals(), []);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

// The question of several forms (Your turn), with a form that asked after the card came up. Once the
// person ticks it, the words they type are its answer too, also when its first send fails.
// The AI is the scripted stand-in and every employer is made up.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts your-turn-ticked
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { closeForms } from "./approval-steps.ts";
import { appWith, importCvs, importTurn } from "./fit-steps.ts";
import { messagesOf } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import {
  asksNotice,
  HARBOUR,
  MAPS,
  refusesToKeep,
  said,
  seedNotice,
  turnPage,
} from "./turn-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
after(closeForms);

// Made-up data only (AGENTS.md, rule 8).
const TYPED = "Two months, or less";
const say = messagesOf("en");

const answersOf = (page: Page, id: number) =>
  page.evaluate(async (of) => {
    const { runs } = await window.applycalm.getJob(of);
    return runs.flatMap(({ events }) =>
      events.flatMap((event) => {
        if (event.kind !== "answer") return [];
        return ["text" in event ? event.text : null];
      }),
    );
  }, String(id));

/** Waits until the page takes a press again after what came up on it. */
const rested = (page: Page) =>
  until("the page at rest", async () =>
    (await turnPage(page).locator("[data-moved]").count()) === 0 ? true : undefined,
  );

void test("words typed after a late form was ticked go to it on Try again", LIMIT, async () => {
  const app = await appWith("your-turn-ticked", "en", [importTurn("en")], "light");
  const { page, userData } = app;
  const card = turnPage(page).locator("[data-part=shared-question]");
  const form = (id: number) => card.locator(`li[data-application="${id}"]`);
  try {
    await importCvs(page);
    const { harbour, quarry } = await seedNotice(userData);
    await goTo(page, `#applications/turn/questions/${quarry}`);
    await shown(form(quarry), { timeout: STEP_MS });
    const maps = await asksNotice(userData);
    // The app hears of the new form once something of an application changes.
    const renamed = { application: String(harbour), name: HARBOUR.role };
    await page.evaluate((input) => window.applycalm.renameApplication(input), renamed);
    await shown(form(maps), { timeout: STEP_MS });
    await rested(page);
    await form(maps).getByRole("checkbox").click();
    await card.getByRole("textbox", { name: say("question.answer") }).fill(TYPED);
    await refusesToKeep(userData, maps, true);
    const send = say("turn.together.send_other", { n: "4" });
    await card.getByRole("button", { name: send, exact: true }).click();
    const failed = say("turn.said.form.failed", { name: `\u2068${MAPS.company}\u2069` });
    await shown(said(page).getByText(failed, { exact: true }), { timeout: STEP_MS });
    assert.deepEqual(await answersOf(page, quarry), [TYPED]);
    await refusesToKeep(userData, maps, false);
    await rested(page);
    await said(page)
      .getByRole("button", { name: say("run.tryAgain"), exact: true })
      .click();
    const kept = await until("the answer of the form that failed", async () => {
      const answers = await answersOf(page, maps);
      return answers.length === 0 ? undefined : answers;
    });
    assert.deepEqual(kept, [TYPED]);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the test ran", neverInFront);

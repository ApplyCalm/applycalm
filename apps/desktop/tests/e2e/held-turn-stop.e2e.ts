// A turn that stops before Codex starts never used the tab, so the form a page sent before it stays
// held, and Send it still sends it once (ARCHITECTURE §4.4). A turn for another application takes
// the tab all the same, so it drops the form.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts held-turn-stop
import assert from "node:assert/strict";
import { existsSync, mkdirSync, renameSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { choose, handoff, read, toFill, turnsIn } from "./fill-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// The job link is the form's own page, whose script sends the form once a start date is chosen.
const FORM = forms.pageUrl("choice-posts-here");
const SITE = new URL(FORM).host;
// Made-up data only (AGENTS.md, rule 8).
const WHEN = "When could you start at Orchard Lane?";
const ASKS_TURN = {
  calls: [
    read,
    choose("Start date", "March"),
    { name: "ac_ask_user", arguments: { question: WHEN, draft: "In March." } },
  ],
};
const LEFT = "I chose March as your start date. The page wants to send the form: send it yourself.";
const CHOICE_TURN = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
};
const NEXT_TURN = {
  calls: [read, handoff("button_needs_human", "Nothing more to fill. Press Send when ready.")],
};

const sent = () => forms.requests.filter((request) => request.submit).length;

/**
 * Puts a folder where the provider's confirmation goes, which stops the next turn before Codex
 * starts, and gives back how to undo it. The confirmed provider waits aside meanwhile.
 */
function breakProvider(data: string): () => void {
  const provider = join(data, "codex-provider.json");
  const kept = existsSync(provider);
  if (kept) renameSync(provider, `${provider}.aside`);
  mkdirSync(provider);
  return () => {
    rmdirSync(provider);
    if (kept) renameSync(`${provider}.aside`, provider);
  };
}

/** Reads application `id` until a form it held ended, and gives whether each that ended was sent. */
async function heldEnds(page: Page, id: string): Promise<boolean[]> {
  const deadline = Date.now() + STEP_MS;
  const ends = async (): Promise<boolean[]> => {
    const view = await page.evaluate((application) => window.applycalm.getJob(application), id);
    const each = view.runs
      .flatMap((run) => run.events)
      .flatMap((event) => (event.kind === "heldEnded" ? [event.sent] : []));
    if (each.length > 0) return each;
    if (Date.now() > deadline) throw new Error("No form the application held ended in time");
    return ends();
  };
  return ends();
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a fill turn that stops before Codex starts keeps the held form, and Send it sends it once`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASKS_TURN, NEXT_TURN]);
      const app = await appWith(`held-turn-stop-${language}`, language, turns);
      const say = messagesOf(language);
      const before = sent();
      try {
        await toFill(app.page, say, FORM, "question");
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        const mend = breakProvider(app.userData);
        const question = app.page.locator("article").filter({ hasText: say("question.title") });
        await question.getByRole("textbox", { name: say("question.answer") }).fill("In March.");
        await question.getByRole("button", { name: say("question.send") }).click();
        await shown(app.page.getByText(say("run.ended.stopped")), { timeout: STEP_MS });
        assert.equal(await app.page.getByText(say("feed.heldNotSent", { site: SITE })).count(), 0);
        mend();
        await card.getByRole("button", { name: say("feed.sendIt") }).click();
        await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "in en, another application's turn drops the held form unsent, though it stops before Codex starts",
  LIMIT,
  async () => {
    const app = await appWith("held-other-stop", "en", turnsIn("en", FORM, [CHOICE_TURN]));
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "handoff");
      const card = app.page
        .getByRole("article")
        .filter({ hasText: say("feed.held", { site: SITE }) });
      await shown(card, { timeout: STEP_MS });
      const id = shownId(app.page);
      breakProvider(app.userData);
      await app.page.evaluate(() => {
        location.hash = "#workspace";
      });
      await send(app.page, say, forms.pageUrl("employer"));
      await shown(app.page.getByText(say("run.ended.stopped")), { timeout: STEP_MS });
      // The tab is the new application's now, so the first one's feed can no longer send its form.
      assert.deepEqual(await heldEnds(app.page, id), [false]);
      assert.equal(sent(), before);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

// A turn that stops before Codex starts never used the tab, so the form a page sent before it stays
// held, and Send it still sends it once (ARCHITECTURE §4.4).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts held-turn-stop
import assert from "node:assert/strict";
import { existsSync, mkdirSync, renameSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { choose, handoff, read, toFill, turnsIn } from "./fill-steps.ts";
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
const NEXT_TURN = {
  calls: [read, handoff("button_needs_human", "Nothing more to fill. Press Send when ready.")],
};

const sent = () => forms.requests.filter((request) => request.submit).length;

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a fill turn that stops before Codex starts keeps the held form, and Send it sends it once`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASKS_TURN, NEXT_TURN]);
      const app = await appWith(`held-turn-stop-${language}`, language, turns);
      const say = messagesOf(language);
      const before = sent();
      // A folder where the provider's confirmation goes stops the next turn before Codex starts.
      const provider = join(app.userData, "codex-provider.json");
      try {
        await toFill(app.page, say, FORM, "question");
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        // The provider the first turns confirmed waits aside, so the folder takes its place.
        const kept = existsSync(provider);
        if (kept) renameSync(provider, `${provider}.aside`);
        mkdirSync(provider);
        const question = app.page.locator("article").filter({ hasText: say("question.title") });
        await question.getByRole("textbox", { name: say("question.answer") }).fill("In March.");
        await question.getByRole("button", { name: say("question.send") }).click();
        await shown(app.page.getByText(say("run.ended.stopped")), { timeout: STEP_MS });
        assert.equal(await app.page.getByText(say("feed.heldNotSent", { site: SITE })).count(), 0);
        rmdirSync(provider);
        if (kept) renameSync(`${provider}.aside`, provider);
        await card.getByRole("button", { name: say("feed.sendIt") }).click();
        await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);

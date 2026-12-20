// A turn its provider check stops takes nothing over (Next 321). One application is worked on at a
// time (PRD §2), so a turn that starts makes the one at work give way. A turn that can't start,
// as its account's provider confirmation can't be read, leaves the turn at work going.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts provider-first
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { breakProvider, endings, firstTurnCalls, send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const OTHER = forms.pageUrl("greenhouse");
// The turn opens its job, then works until something stops it.
const WAITS = { calls: firstTurnCalls(LINK).slice(0, 1), waits: true };

/** The Stop of the turn at work in the application the page shows. */
const stopOf = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("composer.stop"), exact: true });

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language}, a start on another application its provider check stops leaves the turn at work going`,
    LIMIT,
    async () => {
      const userData = freshFolder(`provider-first-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [WAITS] })}\n`);
      const app = await startApp(userData, { language, appearance });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        await shown(stopOf(page, say), { timeout: STEP_MS });
        const first = shownId(page);
        const mend = breakProvider(userData);
        await page.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
        await shownWhen(page, () => location.hash.endsWith("workspace/new"));
        await send(page, say, OTHER);
        await shown(page.getByText(say("run.ended.stopped")), { timeout: STEP_MS });
        mend();
        await page.locator(`nav a[href$='workspace/${first}']`).click();
        await shown(stopOf(page, say), { timeout: STEP_MS });
        assert.deepEqual(await endings(page), ["working"]);
        assert.equal(await page.getByText(say("run.ended.otherApplication")).count(), 0);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);

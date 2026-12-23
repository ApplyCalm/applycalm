// A turn its provider check stops takes nothing over (Next 321). One application is worked on at a
// time (PRD §2), so a turn that starts makes the one at work give way. A turn that can't start,
// as its account's provider confirmation can't be read or holds no provider, leaves the turn at
// work going.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts provider-first
import assert from "node:assert/strict";
import { existsSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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
import { breakProvider, endings, firstTurnCalls, send, shownId, startNow } from "./job-steps.ts";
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

/**
 * Puts text that isn't a provider where the confirmation goes, and gives back how to undo it. The
 * confirmed provider waits aside meanwhile, and the text moves in whole, as the app saves a file.
 */
function garbleProvider(data: string): () => void {
  const provider = join(data, "codex-provider.json");
  const kept = existsSync(provider);
  if (kept) renameSync(provider, `${provider}.aside`);
  writeFileSync(`${provider}.garbled`, "not a provider", { mode: 0o600 });
  renameSync(`${provider}.garbled`, provider);
  return () => {
    rmSync(provider);
    if (kept) renameSync(`${provider}.aside`, provider);
  };
}

const BREAKS = [
  ["is a folder", breakProvider],
  ["holds no provider", garbleProvider],
] as const;

/** The Stop of the turn at work in the application the page shows. */
const stopOf = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("composer.stop"), exact: true });

const CASES = (
  [
    ["en", "light"],
    ["ar", "dark"],
  ] as const
).flatMap(([language, appearance]) =>
  BREAKS.map(([what, broken]) => ({ language, appearance, what, broken })),
);

for (const { language, appearance, what, broken } of CASES) {
  void test(
    `in ${language}, a start on another application whose provider file ${what} leaves the turn at work going`,
    LIMIT,
    async () => {
      const userData = freshFolder(`provider-first-${what.replaceAll(" ", "-")}-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [WAITS] })}\n`);
      const app = await startApp(userData, { language, appearance });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        await shown(stopOf(page, say), { timeout: STEP_MS });
        const first = shownId(page);
        const mend = broken(userData);
        await page.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
        await shownWhen(page, () => location.hash.endsWith("workspace/new"));
        await send(page, say, OTHER);
        await startNow(page, say);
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

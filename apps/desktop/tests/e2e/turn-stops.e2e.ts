// A turn that a newer one stops, in the real app (gap review of 2026-12-13, finding 23): one
// application is worked on at a time, so a turn the person starts on another application stops
// the one at work, and that turn's feed says so. Two messages sent at once to one application
// start one turn, and the second stops nothing (council on #212).
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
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
import { endings, firstTurnCalls, send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// The pictures, kept in apps/desktop/dist/e2e/turn-stops for the owner.
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "turn-stops",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const OTHER = forms.pageUrl("greenhouse");
// Every turn opens its job, then works until something stops it.
const WAITS = { calls: firstTurnCalls(LINK).slice(0, 1), waits: true };
const TWO = ["Lead with the map work, please.", "And keep the cover note short."];

/** The Stop of the turn at work in the application the page shows. */
const stopOf = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("composer.stop"), exact: true });

/** Starts a second application from the sidebar's New application, and waits for its turn. */
async function startOther(page: Page, say: Say, first: string): Promise<void> {
  await page.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
  await shownWhen(page, () => location.hash.endsWith("workspace/new"));
  await send(page, say, OTHER);
  await shownWhen(
    page,
    ({ first: id }) =>
      !location.hash.endsWith(`workspace/${String(id)}`) && /workspace\/\d+$/.test(location.hash),
    { first },
  );
  await shown(stopOf(page, say), { timeout: STEP_MS });
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language}, a turn the person's start on another application stopped says so, and Try again goes on`,
    LIMIT,
    async () => {
      const userData = freshFolder(`turn-stops-other-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [WAITS] })}\n`);
      const app = await startApp(userData, { language, appearance });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        await shown(stopOf(page, say), { timeout: STEP_MS });
        const first = shownId(page);
        await startOther(page, say, first);
        await page.locator(`nav a[href$='workspace/${first}']`).click();
        const line = page.getByText(say("run.ended.otherApplication"));
        await shown(line, { timeout: STEP_MS });
        assert.deepEqual(await endings(page), ["ended: otherApplication"]);
        await page.screenshot({ path: join(shots, `${language}-${appearance}.png`) });
        await page.getByRole("button", { name: say("run.tryAgain") }).click();
        await shown(stopOf(page, say), { timeout: STEP_MS });
        assert.deepEqual(await endings(page), ["ended: otherApplication", "working"]);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "in en, two messages sent at once start one turn, which neither stops",
  LIMIT,
  async () => {
    const userData = freshFolder("turn-stops-two");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [WAITS] })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      await stopOf(page, say).click({ timeout: STEP_MS });
      await shown(page.getByText(say("run.ended.byPerson")), { timeout: STEP_MS });
      const sent = { application: shownId(page), texts: TWO };
      await page.evaluate(({ application, texts }) => {
        const each = texts.map((text) => window.applycalm.sendJobMessage({ application, text }));
        return Promise.all(each);
      }, sent);
      await stopOf(page, say).click({ timeout: STEP_MS });
      await shown(page.getByText(say("run.ended.byPerson")).nth(1), { timeout: STEP_MS });
      // A turn may start after the second Stop, as a message's turn waits for none at work; but no
      // turn of the application ends stopped by another.
      const ends = await endings(page);
      assert.deepEqual(
        ends.filter((end) => end !== "ended: byPerson" && end !== "working"),
        [],
      );
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

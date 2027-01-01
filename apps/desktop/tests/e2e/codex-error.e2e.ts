// A turn Codex ends as failed, through the real app with the scripted stand-in for the agent, in
// English and in Arabic (gap review of 2026-12-13, finding 22): the feed says Codex ended the turn
// with an error and shows what Codex said, as T3 Code shows a provider's failure, where it said
// only that Codex stopped. Try again goes on. It keeps pictures of the feed in
// apps/desktop/dist/e2e/codex-error.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { endings, firstTurnCalls, send, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "codex-error",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8). Codex says it in English whatever the app's language.
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const SAID =
  "Selected model is at capacity. See https://status.made-up.example for when it is back.";

void test(
  `in ar, a turn Codex ends as failed shows what Codex said, and Try again goes on`,
  LIMIT,
  async () => {
    const userData = freshFolder(`codex-error-ar`);
    // The first turn opens the job, then Codex ends it as failed. The next asks about the site.
    const calls = firstTurnCalls(FORM);
    const turns = [{ calls: calls.slice(0, 1), failsWith: SAID }, { calls }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "ar", appearance: "light" });
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await send(page, say, LINK);
      await shown(page.getByText(say("run.ended.codexError")), { timeout: STEP_MS });
      const said = page.getByText(SAID, { exact: true });
      await shown(said);
      await shown(page.getByText(say("run.ended.codexSaid"), { exact: true }));
      // Codex's words are its own: they run in their own direction, and nothing in them opens.
      assert.equal(await said.getAttribute("dir"), "auto");
      assert.equal(await page.getByRole("link", { name: /status\.made-up/ }).count(), 0);
      assert.deepEqual(await endings(page), ["failed: codexError"]);
      await page.screenshot({ path: join(shots, `ar-failed.png`) });
      await page.getByRole("button", { name: say("run.tryAgain") }).click();
      await siteCard(page, say, FORM);
    } finally {
      await app.close();
    }
  },
);

// Codex's details can hold a request id with no space in it, and more than one line.
const LONG = `Codex could not reach the model.\nRequest made-up-${"a1b2c3d4".repeat(40)}`;

void test(
  "Codex's words wrap inside the feed and keep their lines, however long a word",
  LIMIT,
  async () => {
    const userData = freshFolder("codex-error-long");
    const calls = firstTurnCalls(FORM);
    const turns = [{ calls: calls.slice(0, 1), failsWith: LONG }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "ar", appearance: "dark" });
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await send(page, say, LINK);
      const said = page.getByText("Codex could not reach the model.");
      await shown(said, { timeout: STEP_MS });
      // The feed clips what runs past it, so the design review sees no spill: measure it here.
      const inside = await said.evaluate((one) => {
        let feed = one.parentElement;
        while (feed !== null && getComputedStyle(feed).overflowX === "visible")
          feed = feed.parentElement;
        const words = one.getBoundingClientRect();
        const edges = feed?.getBoundingClientRect();
        // A word that does not wrap runs out of the paragraph, whose own box stays inside the feed.
        const wraps = one.scrollWidth <= one.clientWidth;
        return (
          wraps && edges !== undefined && words.left >= edges.left && words.right <= edges.right
        );
      });
      assert.ok(inside, "Codex's words run past the edge of the feed");
      const lines = await said.evaluate((one) => (one instanceof HTMLElement ? one.innerText : ""));
      assert.match(lines, /^Codex could not reach the model\.\nRequest made-up-/);
      await page.screenshot({ path: join(shots, "ar-long.png") });
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

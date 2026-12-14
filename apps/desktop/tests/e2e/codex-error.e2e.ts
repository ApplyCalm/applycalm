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

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a turn Codex ends as failed shows what Codex said, and Try again goes on`,
    LIMIT,
    async () => {
      const userData = freshFolder(`codex-error-${language}`);
      // The first turn opens the job, then Codex ends it as failed. The next asks about the site.
      const calls = firstTurnCalls(FORM);
      const turns = [{ calls: calls.slice(0, 1), failsWith: SAID }, { calls }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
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
        await page.screenshot({ path: join(shots, `${language}-failed.png`) });
        await page.getByRole("button", { name: say("run.tryAgain") }).click();
        await siteCard(page, say, FORM);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);

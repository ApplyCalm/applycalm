// Find over a feed the app draws again as the agent works, through the real app with the scripted
// agent: an entry that arrives while the bar is open is counted, and the bar keeps its phrase.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts find-live
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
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
import { counted, fieldOf, findFacts, openFind } from "./find-steps.ts";
import { endings, firstTurnCalls, send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

void test(
  "with the agent at work, an entry that arrives under find is counted and marked",
  LIMIT,
  async () => {
    const userData = freshFolder("find-live");
    // The turn opens the job, then works until it is stopped.
    const turns = [{ calls: firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1), waits: true }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, forms.pageUrl("employer"));
      const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
      await shown(stop, { timeout: STEP_MS });
      // The first sentence of the line a stopped run leaves, which the feed does not hold yet.
      const [phrase = ""] = say("run.ended.byPerson").split(".");
      await openFind(page, say);
      await fieldOf(page, say).fill(phrase);
      await counted(page, 0);
      await stop.click();
      await counted(page, 1, 1);
      assert.deepEqual((await findFacts(page)).inHand, [phrase]);
      assert.equal(await fieldOf(page, say).inputValue(), phrase);
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, finding the whole Stop note distinguishes it from a Codex error`,
    LIMIT,
    async () => {
      const userData = freshFolder(`find-stop-${language}`);
      const calls = firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1);
      const turns = [
        { calls, failsWith: "Model at capacity." },
        { calls, waits: true },
      ];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, forms.pageUrl("employer"));
        await shown(page.getByText(say("run.ended.codexError"), { exact: true }), {
          timeout: STEP_MS,
        });
        await page.getByRole("button", { name: say("run.tryAgain"), exact: true }).click();
        await page
          .getByRole("button", { name: say("composer.stop"), exact: true })
          .click({ timeout: STEP_MS });
        const note = say("run.ended.byPerson");
        await shown(page.getByText(note, { exact: true }), { timeout: STEP_MS });
        assert.deepEqual(await endings(page), ["failed: codexError", "ended: byPerson"]);
        await openFind(page, say);
        await fieldOf(page, say).fill(note);
        await shown(page.locator("[data-part=feed][data-find-marks]"));
        const marks = await findFacts(page);
        assert.deepEqual(marks.inHand, [note]);
        assert.equal(marks.others, 0);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);

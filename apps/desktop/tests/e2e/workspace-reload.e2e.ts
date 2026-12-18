import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard, stopNote } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { blockAttachments, failRefresh } from "./workspace-read-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const link = forms.pageUrl("employer");
const form = forms.pageUrl("greenhouse");

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  const working = say("feed.working", { duration: "" }).trim();
  const worked = say("feed.worked", { duration: "" }).trim();
  for (const reopen of [false, true]) {
    void test(
      `Reload keeps Activity ${reopen ? "open" : "closed"} until the turn ends in ${language}`,
      LIMIT,
      async () => {
        const cue = join(freshFolder("reload-fold"), "turn-ends");
        const turn = { calls: firstTurnCalls(form), endsWhen: cue };
        const app = await appWith(`fold-${language}-${reopen}`, language, [turn]);
        const { page } = app;
        try {
          await send(page, say, link);
          await siteCard(page, say, form);
          const id = shownId(page);
          const unblock = blockAttachments(app.userData, id);
          await failRefresh(page, say, id);
          const fold = page.locator("[data-part=run] > button");
          await shown(fold.filter({ hasText: say("workspace.activity") }));
          await fold.click();
          if (reopen) await fold.click();
          assert.equal(await fold.getAttribute("aria-expanded"), String(reopen));
          unblock();
          await page.getByRole("button", { name: say("workspace.reload") }).click();
          await shown(fold.filter({ hasText: working }));
          assert.equal(await fold.getAttribute("aria-expanded"), String(reopen));
          writeFileSync(cue, "");
          await shown(fold.filter({ hasText: worked }), { timeout: STEP_MS });
          assert.equal(await fold.getAttribute("aria-expanded"), "false");
        } finally {
          writeFileSync(cue, "");
          await app.close();
        }
      },
    );
  }

  void test(
    `a late Stop from Activity leaves the next turn running in ${language}`,
    LIMIT,
    async () => {
      const cue = join(freshFolder("reload-stop"), "turn-ends");
      const reading = { calls: firstTurnCalls(form), endsWhen: cue };
      const fit = { calls: [{ name: "ac_resume_list", arguments: {} }], waits: true };
      const app = await appWith(`late-stop-${language}`, language, [IMPORT_TURN, reading, fit]);
      const { page } = app;
      try {
        await importCvs(page);
        await send(page, say, link);
        const card = await siteCard(page, say, form);
        const id = shownId(page);
        const unblock = blockAttachments(app.userData, id);
        await failRefresh(page, say, id);
        const activity = await page.evaluate((job) => window.applycalm.getJobActivity(job), id);
        assert.ok(activity.turnId !== undefined);
        unblock();
        writeFileSync(cue, "");
        const fold = page.locator("[data-part=run] > button");
        await shown(fold.filter({ hasText: worked }), { timeout: STEP_MS });
        await card.getByRole("button", { name: say("site.confirm") }).click();
        const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
        await shown(stop, { timeout: STEP_MS });
        const current = await page.evaluate((job) => window.applycalm.getJobActivity(job), id);
        assert.equal(current.working, true);
        assert.notEqual(current.turnId, activity.turnId);
        await page.evaluate(({ job, turn }) => window.applycalm.stopJob(job, turn), {
          job: id,
          turn: activity.turnId,
        });
        assert.deepEqual(
          await page.evaluate((job) => window.applycalm.getJobActivity(job), id),
          current,
        );
        await stop.click();
        await shown(stopNote(page, say), { timeout: STEP_MS });
      } finally {
        writeFileSync(cue, "");
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);

// What the app goes on with after it closed on a turn (ROADMAP, Phase 2): the next start goes on
// by itself from what the run kept, and a step nobody started waits for the person's Continue.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  assertNoErrorsLogged,
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { endings, firstTurnCalls, JOB, kindsShown, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const CALLS = firstTurnCalls(FORM);

const script = (userData: string, turns: readonly object[]) => {
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
};

const open = (page: Page, id: string) =>
  page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);

/** Starts the app on `userData`, runs `steps` and closes it, whatever they did. */
async function during<T>(
  userData: string,
  language: Language,
  steps: (page: Page) => Promise<T>,
): Promise<T> {
  const app = await startApp(userData, { language, appearance: "light" });
  try {
    return await steps(app.page);
  } finally {
    await app.close();
  }
}

{
  const say = messagesOf("ar");

  void test(
    `a turn the app closed on goes on by itself at the next start, in ar`,
    LIMIT,
    async () => {
      const userData = freshFolder(`resume-alone-ar`);
      // The job is kept before the app closes, and the route and the site are still to come.
      script(userData, [{ calls: CALLS.slice(0, 3), waits: true }]);
      const id = await during(userData, "ar", async (page) => {
        await send(page, say, LINK);
        await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
        return shownId(page);
      });
      script(userData, [{ calls: CALLS.slice(3) }]);
      await during(userData, "ar", async (page) => {
        await open(page, id);
        await siteCard(page, say, FORM);
        await shown(page.getByText(say("run.ended.wentOn"), { exact: true }));
        assert.equal(await page.getByRole("button", { name: say("run.continue") }).count(), 0);
        assert.equal((await endings(page))[0], "failed: stopped");
        assert.equal((await endings(page)).length, 2);
      });
      // The card waits on the person, so a third start goes on with nothing.
      await during(userData, "ar", async (page) => {
        await open(page, id);
        await siteCard(page, say, FORM);
        assert.equal((await endings(page)).length, 2);
        assert.equal((await kindsShown(page)).filter((kind) => kind === "site").length, 1);
      });
      assertNoErrorsLogged(userData);
    },
  );

  void test(`a step that never started waits for Continue, in ar`, LIMIT, async () => {
    const userData = freshFolder(`resume-continue-ar`);
    script(userData, [{ calls: CALLS.slice(0, 3) }]);
    const id = await during(userData, "ar", async (page) => {
      await send(page, say, LINK);
      await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
      await shownWhen(
        page,
        ({ stop }) => document.querySelector(`button[aria-label="${String(stop)}"]`) === null,
        { stop: say("composer.stop") },
        { timeout: STEP_MS },
      );
      // While the app stays open, the end of the turn says that the agent asked for nothing.
      await shown(page.getByText(say("run.ended.askedNothing"), { exact: true }), {
        timeout: STEP_MS,
      });
      await shown(page.getByRole("button", { name: say("run.continue"), exact: true }));
      assert.equal(await page.getByText(say("run.ended.notStarted"), { exact: true }).count(), 0);
      return shownId(page);
    });
    script(userData, [{ calls: CALLS.slice(3) }]);
    await during(userData, "ar", async (page) => {
      await open(page, id);
      const goOn = page.getByRole("button", { name: say("run.continue"), exact: true });
      await shown(goOn, { timeout: STEP_MS });
      await shown(page.getByText(say("run.ended.notStarted"), { exact: true }));
      assert.equal(await page.getByText(say("run.ended.askedNothing"), { exact: true }).count(), 0);
      assert.deepEqual(await endings(page), ["ended"]);
      await goOn.click();
      await siteCard(page, say, FORM);
      assert.equal(await goOn.count(), 0);
      assert.equal((await endings(page)).length, 2);
    });
    assertNoErrorsLogged(userData);
  });
}

void test("the app never came to the front while the tests ran", neverInFront);

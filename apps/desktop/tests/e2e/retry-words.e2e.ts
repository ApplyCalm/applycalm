// A run's end tells the person to press Try again only where Try again can start a turn: not where
// no turn is due, as once the posting closed, the application left work or a card waits on the
// person, nor where Pi has no job link to work from (PR 346).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { appWith, FIT_TURN, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { untilNoCheck } from "./posting-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// Codex stops before it finishes, which the feed words as stopped.
const STOPS = { turns: [{ calls: [], ended: "interrupted" }] };
// Each test's job has a posting of its own, so closing one leaves the others open.
const postingOf = (name: string) => `${forms.pageUrl("employer")}?posting=${name}`;
const FORM = forms.pageUrl("greenhouse");

/** Starts the app in `language`, where Codex stops each run before it finishes. */
async function appThatStops(name: string, language: "en" | "ar") {
  const folder = freshFolder(name);
  writeFileSync(fakeHarnessFile(folder), JSON.stringify(STOPS));
  const app = await startApp(folder, { language, appearance: "light" });
  return { app, say: messagesOf(language) };
}

/** Starts an application from `text` and waits for its run's end, which offers Try again. */
async function stoppedRun(page: Page, say: Say, text: string): Promise<void> {
  await setPageSize(page, { width: 1280, height: 800 });
  await send(page, say, text);
  const feed = page.locator("[data-part=feed]");
  await shown(feed.getByRole("button", { name: say("run.tryAgain") }), { timeout: STEP_MS });
  await shown(feed.getByText(say("run.ended.stopped"), { exact: true }));
}

/** The stopped run's end says why it ended, with no Try again to press or read. */
async function endsWithoutRetry(page: Page, say: Say): Promise<void> {
  const feed = page.locator("[data-part=feed]");
  await shown(feed.getByText(say("run.endedWhy.stopped"), { exact: true }), { timeout: STEP_MS });
  assert.equal(await page.getByRole("button", { name: say("run.tryAgain") }).count(), 0);
  assert.equal(await feed.getByText(say("run.tryAgain"), { exact: false }).count(), 0);
}

/** Leaves the open application for the list, and opens it again, as the person does. */
async function openAgain(page: Page): Promise<void> {
  const id = shownId(page);
  await page.evaluate(() => {
    location.hash = "#applications";
  });
  await shown(page.locator("main li").first(), { timeout: STEP_MS });
  await page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);
  await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `a run's end after the posting closed offers no Try again, in ${language}`,
    LIMIT,
    async () => {
      const posting = postingOf("closed-" + language);
      const since = forms.requests.length;
      const { app, say } = await appThatStops("retry-closed-" + language, language);
      try {
        await stoppedRun(app.page, say, posting);
        // The watch drops a check asked while the workspace's own check still runs.
        await untilNoCheck(app.page, forms.requests, shownId(app.page), since);
        forms.closePosting(posting);
        await openAgain(app.page);
        await shown(app.page.getByText(say("feed.postingClosed"), { exact: true }), {
          timeout: STEP_MS,
        });
        await endsWithoutRetry(app.page, say);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `a run's end of an applied application offers no Try again, in ${language}`,
    LIMIT,
    async () => {
      const posting = postingOf("applied-" + language);
      const { app, say } = await appThatStops("retry-applied-" + language, language);
      try {
        await stoppedRun(app.page, say, posting);
        const id = shownId(app.page);
        await app.page.evaluate(
          (application) => window.applycalm.moveApplication({ application, status: "applied" }),
          id,
        );
        await app.page.reload();
        await endsWithoutRetry(app.page, say);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `a run's end on a Pi job with no link offers no Try again, in ${language}`,
    LIMIT,
    async () => {
      const { app, say } = await appThatStops("retry-pi-" + language, language);
      try {
        await stoppedRun(app.page, say, "Sample Shop support");
        await app.page.evaluate(() =>
          window.applycalm.changeSettings({ piModel: "openai/sample" }),
        );
        await app.page.reload();
        const picker = app.page.locator("[data-part=agent-picker]");
        await shown(picker.filter({ hasText: "openai/sample" }), { timeout: STEP_MS });
        await endsWithoutRetry(app.page, say);
        const notice = app.page.getByText(say("settings.providers.pi.link"), { exact: true });
        assert.equal(await notice.count(), 1);
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `a run's end while the fit card waits offers no Try again, in ${language}`,
    LIMIT,
    async () => {
      const fitStops = { ...FIT_TURN, ended: "interrupted" };
      const turns = [importTurn(language), { calls: firstTurnCalls(FORM) }, fitStops];
      const app = await appWith("retry-fit-" + language, language, turns);
      const say = messagesOf(language);
      try {
        await importCvs(app.page);
        await toFitCard(app.page, say, { link: FORM, form: FORM });
        await endsWithoutRetry(app.page, say);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app stayed in the background", neverInFront);

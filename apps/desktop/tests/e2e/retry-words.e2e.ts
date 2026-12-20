// A run's end tells the person to press Try again only where Try again can start a turn: not once
// the posting closed, the application left work, or Pi has no job link to work from (PR 346).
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
import { send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
// Codex stops before it finishes, which the feed words as stopped.
const STOPS = { turns: [{ calls: [], ended: "interrupted" }] };
// Each test's job has a posting of its own, so closing one leaves the others open.
const postingOf = (name: string) => `${forms.pageUrl("employer")}?posting=${name}`;

/** Starts an application whose one turn stops, and waits for its end, which offers Try again. */
async function stoppedRun(name: string, language: "en" | "ar", text: string) {
  const folder = freshFolder(name);
  writeFileSync(fakeHarnessFile(folder), JSON.stringify(STOPS));
  const app = await startApp(folder, { language, appearance: "light" });
  const say = messagesOf(language);
  await setPageSize(app.page, { width: 1280, height: 800 });
  await send(app.page, say, text);
  const feed = app.page.locator("[data-part=feed]");
  await shown(feed.getByRole("button", { name: say("run.tryAgain") }), { timeout: STEP_MS });
  await shown(feed.getByText(say("run.ended.stopped"), { exact: true }));
  return { app, say };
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
      const { app, say } = await stoppedRun("retry-closed-" + language, language, posting);
      try {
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
      const { app, say } = await stoppedRun("retry-applied-" + language, language, posting);
      try {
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
      const { app, say } = await stoppedRun(
        "retry-pi-" + language,
        language,
        "Sample Shop support",
      );
      try {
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
}

void test("the app stayed in the background", neverInFront);

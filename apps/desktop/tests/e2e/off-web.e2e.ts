// A job link off the public web, through the real app, in English and in Arabic (ARCHITECTURE
// §4.4): the tools end the agent's turn at the refused move, and the feed says why (Question 77).
// The scripted agent goes on as one that misread the refusal would, and none of it lands.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SMALLEST, USUAL } from "../../src/main/window-place.ts";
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
import { endings, JOB, send, shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/off-web");

// Made-up data only (AGENTS.md, rule 8). An address of the person's own network by its number, which
// the guard refuses before any load or lookup, so the test asks no real name server.
const LINK = "http://10.20.30.40/jobs/12";
const JOB_LINK = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
// After the refusal the agent keeps the job and opens the link again.
const CALLS = [
  JOB_LINK,
  { name: "ac_job_record", arguments: JOB },
  JOB_LINK,
  { name: "ac_browser_snapshot", arguments: {} },
];

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "light"],
  ["en", "dark"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language} and ${appearance}, the feed explains the stop and Try again starts a new turn`,
    LIMIT,
    async () => {
      const userData = freshFolder(`off-web-${language}-${appearance}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(CALLS)}\n`);
      const app = await startApp(userData, { language, appearance });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        await shown(page.getByText(say("run.ended.notPublic")), { timeout: STEP_MS });
        const retry = page.getByRole("button", { name: say("run.tryAgain") });
        await shown(retry);
        // A temporary lookup failure costs one retry. Only a repeated stop calls for another link.
        const note = say("run.ended.notPublic");
        assert.ok(note.includes(say("run.tryAgain")));
        assert.match(note, language === "en" ? /keeps|repeatedly/ : /استمر|تكرّر|تكرر/);
        // One run, ended by the tools, and no job kept from the calls after the refusal.
        assert.deepEqual(await endings(page), ["ended: notPublic"]);
        const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
        assert.equal(view.application.company, null);
        for (const size of [USUAL, SMALLEST]) {
          await setPageSize(page, size);
          await shown(retry);
          await page.screenshot({
            path: join(shots, `${language}-${appearance}-${size.width}.png`),
          });
        }
        await retry.click();
        await shown(page.getByText(note).nth(1), { timeout: STEP_MS });
        assert.deepEqual(await endings(page), ["ended: notPublic", "ended: notPublic"]);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);

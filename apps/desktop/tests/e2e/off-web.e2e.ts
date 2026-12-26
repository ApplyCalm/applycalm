// A job link off the public web, through the real app, in English and in Arabic (ARCHITECTURE
// §4.4): the tools end the agent's turn at the refused move, and the feed says why (Question 77).
// The scripted agent goes on as one that misread the refusal would, and none of it lands.
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { SMALLEST, USUAL } from "../../src/main/window-place.ts";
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
import { SUMMARY, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import { endings, firstTurnCalls, JOB, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { ANSWER, ASK_TURN, WHY } from "./question-steps.ts";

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

const forms = await startFormServer();
after(() => forms.close());

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a browser refusal leaves the site choice to the person without a retry`,
    LIMIT,
    async () => {
      const form = forms.pageUrl("greenhouse");
      const calls = [...firstTurnCalls(form).slice(2), JOB_LINK];
      const app = await appWith(`off-web-site-${language}`, language, [{ calls }]);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        await untilEnded(page, "ended: notPublic");
        const card = await siteCard(page, say, form);
        const feed = page.locator("[data-part=feed]");
        assert.equal(await feed.getByRole("button", { name: say("run.tryAgain") }).count(), 0);
        await shown(feed.getByText(say("run.ended.notPublicSaved"), { exact: true }));
        await page.screenshot({ path: join(shots, `${language}-site.png`) });
        await card.getByRole("button", { name: say("site.confirm") }).click();
        await shown(page.getByText(say("site.confirmed"), { exact: true }), { timeout: STEP_MS });
        await shown(feed.getByText(say("run.ended.noCv")), { timeout: STEP_MS });
        await shown(feed.getByText(say("run.ended.notPublicSaved"), { exact: true }));
      } finally {
        await app.close();
      }
    },
  );

  void test(
    `in ${language}, a question still needs an answer after the browser stops the agent`,
    LIMIT,
    async () => {
      const form = forms.pageUrl("greenhouse");
      const toForm = {
        name: "ac_browser_navigate",
        arguments: { target: { kind: "confirmed-form" } },
      };
      const fill = { calls: [toForm, ...ASK_TURN.calls, JOB_LINK] };
      const turns = turnsIn(language, form, [fill, { calls: [toForm] }]);
      // The agent finds the public form before it tries to open the job link.
      turns[1] = { calls: firstTurnCalls(form).slice(2) };
      const app = await appWith(`off-web-question-${language}`, language, turns);
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        const fit = await toFitCard(page, say, { link: LINK, form });
        await fit.getByRole("button", { name: say("fit.tailor") }).click();
        await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
        const feed = page.locator("[data-part=feed]");
        await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
        await untilEnded(page, "ended: notPublic");
        const card = feed.locator("article").filter({ hasText: WHY });
        await shown(card, { timeout: STEP_MS });
        assert.equal(await feed.getByRole("button", { name: say("run.tryAgain") }).count(), 0);
        await shown(feed.getByText(say("run.ended.notPublicQuestion")));
        await page.screenshot({ path: join(shots, `${language}-question.png`) });
        await card.getByRole("textbox", { name: say("question.answer") }).fill(ANSWER);
        await card.getByRole("button", { name: say("question.send") }).click();
        // The stopped turn reads as plainly ended from the saved answer until the fifth one starts.
        await untilEnded(page, "ended", 5);
        assert.equal((await endings(page)).length, 5);
        await shown(feed.getByText(say("run.ended.notPublicSaved"), { exact: true }));
        assert.equal(await feed.getByRole("button", { name: say("run.tryAgain") }).count(), 0);
        await page.screenshot({ path: join(shots, `${language}-answered.png`) });
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "an answer sent during a refusal leaves one retry until the next turn starts",
  LIMIT,
  async () => {
    const folder = freshFolder("off-web-stop");
    const stopAsked = join(folder, "stopping");
    const stopsWhen = join(folder, "stopped");
    const endsWhen = join(folder, "finish");
    const form = forms.pageUrl("greenhouse");
    const toForm = {
      name: "ac_browser_navigate",
      arguments: { target: { kind: "confirmed-form" } },
    };
    const fill = { calls: [toForm, ...ASK_TURN.calls, JOB_LINK], stopAsked, stopsWhen };
    const turns = turnsIn("en", form, [fill, { calls: [toForm], endsWhen }]);
    turns[1] = { calls: firstTurnCalls(form).slice(2) };
    const app = await appWith("off-web-answer-during-stop", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: LINK, form });
      await fit.getByRole("button", { name: say("fit.tailor") }).click();
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      const feed = page.locator("[data-part=feed]");
      await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
      const deadline = Date.now() + STEP_MS;
      while (!existsSync(stopAsked)) {
        if (Date.now() > deadline) throw new Error("The browser did not stop the asking turn");
        await setImmediate();
      }
      await page.evaluate((answer) => window.applycalm.answerQuestion(answer), {
        application: shownId(page),
        number: 1,
        text: ANSWER,
        save: false,
      });
      assert.equal((await endings(page)).at(-1), "working");
      writeFileSync(stopsWhen, "");
      await untilEnded(page, "ended: notPublic");
      await shown(feed.getByText(ANSWER, { exact: true }));
      const retry = feed.getByRole("button", { name: say("run.tryAgain") });
      await shown(retry);
      await retry.click();
      await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }));
      assert.equal(await retry.count(), 0);
      await page.screenshot({ path: join(shots, "en-retrying.png") });
      writeFileSync(endsWhen, "");
      await untilEnded(page, "ended");
      assert.deepEqual((await endings(page)).slice(-2), ["ended: notPublic", "ended"]);
      assert.equal(await retry.count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

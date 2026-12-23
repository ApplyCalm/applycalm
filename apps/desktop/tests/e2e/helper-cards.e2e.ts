// The helpers an agent asks, as the person sees them (ARCHITECTURE §3.7): a row in the feed where
// each started, Stop for one alone, the words a screen reader hears at its end, the rows a finished
// run folds away and shows again, also after a restart or a quit, and the record's list of who
// worked. The agent and its helpers are scripted.
// It keeps pictures in apps/desktop/dist/e2e/helper-cards.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts helper-cards
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { Schema } from "effect";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { appWith, attachmentShot, FIT_TURN, fitCard, IMPORT_TURN, importCvs } from "./fit-steps.ts";
import { firstTurnCalls, heard, JOB, send, siteCard, stopNote } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/helper-cards");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");

// Made-up data only (AGENTS.md, rule 8).
const WORDS = {
  en: {
    slow: "Compare the profile's garden planning work with what the posting asks for, line by line",
    quick: "List the skills the posting asks for that the profile does not show",
    answer:
      "The profile shows TypeScript and WebGL.\n\nIt does not show:\n- work with community gardens\n- any planning software before 2021",
  },
  ar: {
    slow: "قارن خبرة الملف في تخطيط الحدائق بما يطلبه الإعلان سطرًا بعد سطر، واذكر ما ينقص",
    quick: "اذكر المهارات التي يطلبها الإعلان ولا تظهر في الملف",
    answer:
      "يذكر الملف TypeScript وWebGL.\n\nولا يذكر:\n- العمل مع الحدائق المجتمعية\n- أي برنامج تخطيط قبل 2021",
  },
};

/** The files that lead a run: each is made by the side the name says, and the other waits for it. */
function cuesIn(name: string) {
  const folder = freshFolder(name);
  return {
    slowStarted: join(folder, "slow-started"),
    quickEnds: join(folder, "quick-ends"),
    agentAsks: join(folder, "agent-asks"),
  };
}

const delegate = (task: string) => ({ name: "ac_delegate", arguments: { task } });
/** The first turn is run 1 and the fit turn run 2, so the first helper is task 3. */
const SLOW_TASK = 3;

/** A fit turn that asks two helpers, waits, asks how the first one stands, then proposes a CV. */
function helperTurns(language: "en" | "ar", cues: ReturnType<typeof cuesIn>) {
  const { slow, quick, answer } = WORDS[language];
  const asks = {
    calls: [
      delegate(slow),
      { ...delegate(quick), when: cues.slowStarted },
      { name: "ac_task_status", arguments: { taskId: SLOW_TASK }, when: cues.agentAsks },
      ...FIT_TURN.calls,
    ],
  };
  // The second helper is asked once the first took its script, so each gets its own.
  const slowHelper = { calls: [], waits: true, startAsked: cues.slowStarted };
  const quickHelper = { calls: [], says: answer, endsWhen: cues.quickEnds };
  return [IMPORT_TURN, { calls: firstTurnCalls(FORM) }, asks, slowHelper, quickHelper];
}

const rowOf = (page: Page, task: string) =>
  page.locator("[data-part=helper]").filter({ hasText: task });

/** `key`'s words before the length of time in them, which a clock decides. */
const beforeTime = (say: Say, key: string) => say(key, { duration: "|" }).split("|")[0] ?? "";

/** Waits until every run is folded with the helpers that are over, then opens the newest. */
async function openLastRun(page: Page, gone: readonly Locator[]) {
  const folded = page.locator("[data-part=run] > button[aria-expanded=false]").last();
  await shown(folded, { timeout: STEP_MS });
  for (const row of gone) assert.equal(await row.count(), 0, "a folded run hides its helper");
  await folded.click();
}

const stands = (row: Locator, say: Say, key: string) =>
  shown(row.getByText(beforeTime(say, key)), { timeout: STEP_MS });

/** Keeps every text the live region is given, on the page's root, one to a line. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    let last = "";
    new MutationObserver(() => {
      const said = document.querySelector("[data-part=announcer]")?.textContent ?? "";
      if (said !== last && said !== "")
        root.setAttribute("data-said", `${root.getAttribute("data-said") ?? ""}${said.trim()}\n`);
      last = said;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

const hears = (page: Page, words: string) =>
  shownWhen(
    page,
    ({ text }) =>
      document.documentElement.getAttribute("data-said")?.includes(String(text)) === true,
    { text: words },
    { timeout: STEP_MS },
  );

const timesSaid = async (page: Page, words: string) =>
  ((await page.locator("html").getAttribute("data-said")) ?? "").split(words).length - 1;

async function hearEachStep(page: Page, say: Say) {
  await openSettings(page, "general");
  const group = page.getByRole("radiogroup", { name: say("settings.announcements.label") });
  await group.getByRole("radio", { name: say("settings.announcements.everything") }).click();
  await shown(
    group.locator("[aria-checked=true]").getByText(say("settings.announcements.everything")),
  );
  await page.goto("applycalm://app/index.html#workspace/new");
}

async function picture(page: Page, part: Locator, name: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await shown(part);
    await attachmentShot(page, join(shots, `${name}-${colorScheme}.png`));
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** Sends the job link and confirms the site, after which the fit turn starts. */
async function toFitTurn(page: Page, say: Say) {
  await importCvs(page);
  await send(page, say, LINK);
  const site = await siteCard(page, say, FORM);
  await site.getByRole("button", { name: say("site.confirm") }).click();
}

const Status = Schema.Struct({
  structuredContent: Schema.Struct({
    taskId: Schema.Int,
    status: Schema.String,
    result: Schema.NullOr(Schema.String),
  }),
});

/** The agent asked how the helper the person stopped stands, and heard of the Stop. */
function agentHeardOfStop(userData: string) {
  const [status] = heard(userData, "ac_task_status");
  const told = Schema.decodeUnknownSync(Status)(status).structuredContent;
  assert.equal(told.taskId, SLOW_TASK);
  assert.equal(told.status, "ended");
  assert.match(told.result ?? "", /^The person stopped this helper/);
}

/** Skips the application, opens its record and checks who the record says worked on it. */
async function readRecord(page: Page, say: Say, language: "en" | "ar") {
  const { slow, quick } = WORDS[language];
  const card = page.locator("article").filter({ hasText: say("fit.title") });
  await card.getByRole("button", { name: say("fit.skip") }).click();
  await shown(card.getByText(say("fit.skipped"), { exact: true }), { timeout: STEP_MS });
  await page.goto("applycalm://app/index.html#applications");
  await page.locator("main").getByRole("link", { name: JOB.role }).click();
  const workers = page.locator("[data-part=workers]");
  await workers.scrollIntoViewIfNeeded();
  await shown(page.getByRole("heading", { name: say("record.workers"), exact: true }));
  assert.equal(await workers.locator(":scope > li").count(), 1);
  const helpers = workers.locator("li li");
  assert.equal(await helpers.count(), 2);
  await stands(helpers.filter({ hasText: slow }), say, "feed.helper.stoppedByYou");
  await stands(helpers.filter({ hasText: quick }), say, "feed.helper.finished");
  await picture(page, workers, `${language}-record`);
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a helper shows where it started, the person stops one alone, and the agent hears it and goes on`,
    LIMIT,
    async () => {
      const cues = cuesIn(`helper-cues-${language}`);
      const { slow, quick, answer } = WORDS[language];
      const say = messagesOf(language);
      let app = await appWith(`helpers-${language}`, language, helperTurns(language, cues));
      const { userData } = app;
      try {
        const { page } = app;
        await hearEachStep(page, say);
        await listen(page);
        await toFitTurn(page, say);
        const first = rowOf(page, slow);
        const second = rowOf(page, quick);
        await stands(first, say, "feed.helper.working");
        await stands(second, say, "feed.helper.working");
        // Its task is longer than the line, so the row opens to it.
        await shown(first.locator("button[aria-expanded=false]"));
        await picture(page, second, `${language}-working`);

        writeFileSync(cues.quickEnds, "");
        await stands(second, say, "feed.helper.finished");
        await hears(page, say("announce.helperFinished", { task: quick }));
        assert.equal(
          await second.getByRole("button", { name: say("feed.helper.stop") }).count(),
          0,
        );

        await first.getByRole("button", { name: say("feed.helper.stop") }).click();
        await stands(first, say, "feed.helper.stoppedByYou");
        await hears(page, say("announce.helperStopped", { task: slow }));

        await picture(page, second, `${language}-closed`);
        await second.locator("button[aria-expanded=false]").click();
        const whole = second.getByText(answer.split("\n").at(-1) ?? "");
        await shown(whole);
        await picture(page, whole, `${language}-open`);

        // The turn works on: it asks how the helper stands, hears of the Stop and proposes a CV.
        writeFileSync(cues.agentAsks, "");
        await fitCard(page, say);
        agentHeardOfStop(userData);
        assert.equal(await timesSaid(page, say("announce.helperFinished", { task: quick })), 1);
        assert.equal(await timesSaid(page, say("announce.helperStopped", { task: slow })), 1);

        // The turn is over, so its run folds with both helpers, and shows them again.
        const card = page.locator("article").filter({ hasText: say("fit.title") });
        await shown(page.locator("[data-part=run] > button[aria-expanded=false]").nth(1), {
          timeout: STEP_MS,
        });
        await picture(page, card, `${language}-folded`);
        await openLastRun(page, [first, second]);
        await stands(first, say, "feed.helper.stoppedByYou");
        await stands(second, say, "feed.helper.finished");
        const address = page.url();
        await app.close();

        app = { ...(await startApp(userData)), userData };
        await app.page.goto(address);
        const again = [rowOf(app.page, slow), rowOf(app.page, quick)] as const;
        await openLastRun(app.page, again);
        await stands(again[0], say, "feed.helper.stoppedByYou");
        await stands(again[1], say, "feed.helper.finished");
        assert.equal(await app.page.locator("[data-part=helper]").count(), 2);
        await readRecord(app.page, say, language);
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a helper that fails says why, and stopping the turn stops the helper still at work with it`,
    LIMIT,
    async () => {
      const cues = cuesIn(`helper-cues-stop-${language}`);
      const { slow, quick } = WORDS[language];
      const say = messagesOf(language);
      const [imported, read] = helperTurns(language, cues);
      const asks = {
        calls: [delegate(slow), { ...delegate(quick), when: cues.slowStarted }],
        waits: true,
      };
      const app = await appWith(`helpers-stop-${language}`, language, [
        imported ?? {},
        read ?? {},
        asks,
        { calls: [], waits: true, startAsked: cues.slowStarted },
        { calls: [], failsWith: "The model is not available." },
      ]);
      try {
        const { page } = app;
        await toFitTurn(page, say);
        await stands(rowOf(page, quick), say, "feed.helper.failed");
        await shown(rowOf(page, quick).getByText(say("feed.helper.noAnswer"), { exact: true }));
        await stands(rowOf(page, slow), say, "feed.helper.working");
        await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
        await shown(stopNote(page, say), { timeout: STEP_MS });
        await stands(rowOf(page, slow), say, "feed.helper.stoppedWithRun");
        await picture(page, rowOf(page, slow), `${language}-stopped-with-turn`);
      } finally {
        await app.close();
      }
    },
  );

void test(
  "a Stop the app could not save shows its notice, and the next press stops the helper",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const { slow } = WORDS.en;
    const app = await appWith("helpers-unsaved-stop", "en", [
      IMPORT_TURN,
      { calls: firstTurnCalls(FORM) },
      { calls: [delegate(slow)], waits: true },
      { calls: [], waits: true },
    ]);
    const db = new DatabaseSync(join(app.userData, "workspace", DATABASE_FILE));
    try {
      const { page } = app;
      await toFitTurn(page, say);
      const row = rowOf(page, slow);
      await stands(row, say, "feed.helper.working");
      db.exec("PRAGMA busy_timeout = 5000");
      db.exec(`CREATE TRIGGER refuse_stop BEFORE UPDATE ON agent_runs
      WHEN NEW.id = ${String(SLOW_TASK)} BEGIN SELECT RAISE(ABORT, 'Stop refused'); END`);
      const stop = row.getByRole("button", { name: say("feed.helper.stop") });
      await stop.click();
      await shown(page.locator('[data-part="error-notice"]'), { timeout: STEP_MS });
      await stands(row, say, "feed.helper.working");
      await picture(page, row, "en-stop-not-saved");
      db.exec("DROP TRIGGER refuse_stop");
      await stop.click();
      await stands(row, say, "feed.helper.stoppedByYou");
      const log = join(freshFolder("helpers-unsaved-stop-log"), "expected.log");
      renameSync(join(app.userData, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), / jobAction\n.*Stop refused/s);
    } finally {
      db.close();
      await app.close();
    }
  },
);

/** How far the last line of `text` begins from the left edge of its own box. */
const lastLineInset = (text: Locator) =>
  text.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const line = [...range.getClientRects()].at(-1);
    return line === undefined ? null : line.left - element.getBoundingClientRect().left;
  });

void test(
  "a quit takes the helper at work with it, and the row says so after the next start",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const { slow } = WORDS.ar;
    let app = await appWith("helpers-quit", "en", [
      IMPORT_TURN,
      { calls: firstTurnCalls(FORM) },
      { calls: [delegate(slow)], waits: true },
      { calls: [], waits: true },
    ]);
    const { userData } = app;
    try {
      await toFitTurn(app.page, say);
      await stands(rowOf(app.page, slow), say, "feed.helper.working");
      const address = app.page.url();
      await app.close();

      // The turn the quit cut off goes on by itself.
      writeFileSync(
        fakeHarnessFile(userData),
        `${JSON.stringify({ turns: [{ calls: [], waits: true }] })}\n`,
      );
      app = { ...(await startApp(userData)), userData };
      const { page } = app;
      await page.goto(address);
      await shown(page.getByRole("button", { name: say("composer.stop"), exact: true }), {
        timeout: STEP_MS,
      });
      const row = rowOf(page, slow);
      await openLastRun(page, [row]);
      await shown(row.getByText(say("feed.helper.stoppedWithApp"), { exact: true }));
      // A task in the other language keeps to the feed's start edge as the row opens.
      await row.locator("button[aria-expanded=false]").click();
      await shown(row.locator("button[aria-expanded=true]"));
      const inset = await lastLineInset(row.getByText(slow, { exact: true }));
      assert.ok(
        inset !== null && Math.abs(inset) < 2,
        `the last line begins ${String(inset)} px in`,
      );
      await picture(page, row, "en-stopped-with-app");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

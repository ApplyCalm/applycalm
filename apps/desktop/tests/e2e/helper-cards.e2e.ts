// The helpers an agent asks, as the person sees them (ARCHITECTURE §3.7): a row in the feed where
// each started, Stop for one alone, the words a screen reader hears at its end, the same rows after
// a restart, and the record's list of who worked. The agent and its helpers are scripted.
// It keeps pictures in apps/desktop/dist/e2e/helper-cards.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts helper-cards
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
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

        // The turn works on: it asks how the helper stands, hears of the Stop and proposes a CV.
        writeFileSync(cues.agentAsks, "");
        await fitCard(page, say);
        const [status] = heard(userData, "ac_task_status");
        const told = Schema.decodeUnknownSync(Status)(status).structuredContent;
        assert.equal(told.taskId, SLOW_TASK);
        assert.equal(told.status, "ended");
        assert.match(told.result ?? "", /^The person stopped this helper/);
        assert.equal(await timesSaid(page, say("announce.helperFinished", { task: quick })), 1);
        assert.equal(await timesSaid(page, say("announce.helperStopped", { task: slow })), 1);

        await second.locator("button[aria-expanded=false]").click();
        const whole = second.getByText(answer.split("\n").at(-1) ?? "");
        await shown(whole);
        await picture(page, whole, `${language}-open`);
        const address = page.url();
        await app.close();

        app = { ...(await startApp(userData)), userData };
        await app.page.goto(address);
        await stands(rowOf(app.page, slow), say, "feed.helper.stoppedByYou");
        await stands(rowOf(app.page, quick), say, "feed.helper.finished");
        assert.equal(await app.page.locator("[data-part=helper]").count(), 2);
        await readRecord(app.page, say, language);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a helper that fails says so, and stopping the turn stops the helper still at work with it",
  LIMIT,
  async () => {
    const cues = cuesIn("helper-cues-stop");
    const { slow, quick } = WORDS.en;
    const say = messagesOf("en");
    const [imported, read] = helperTurns("en", cues);
    const asks = {
      calls: [delegate(slow), { ...delegate(quick), when: cues.slowStarted }],
      waits: true,
    };
    const app = await appWith("helpers-stop", "en", [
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
      await stands(rowOf(page, slow), say, "feed.helper.working");
      await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
      await shown(stopNote(page, say), { timeout: STEP_MS });
      await stands(rowOf(page, slow), say, "feed.helper.stoppedWithRun");
      await picture(page, rowOf(page, slow), "en-stopped-with-turn");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

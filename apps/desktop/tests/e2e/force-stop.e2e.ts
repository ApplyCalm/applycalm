// An agent that does not answer Stop, in the real app with a real program beside the scripted
// agent (docs/t3/thread-actions.md). After 9.5 seconds Force stop takes the place of Stop. It ends
// the program and all it started, and nothing of another agent. A question it asked still takes an
// answer, a held form is the person's to send, the next application starts and the app still quits.
// It keeps pictures in apps/desktop/dist/e2e/force-stop.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts force-stop
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { runsOf } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { startFormServer } from "../forms/server.ts";
import { pidsOnce, plantAgent } from "../stubborn-agent.ts";
import { freshFolder, LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { browserBar, choose, read, toFill, turnsIn, untilEnded } from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { endings, firstTurnCalls, JOB, send, shownId, siteCard, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = join(import.meta.dirname, "../../dist/e2e/force-stop");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const POSTS = forms.pageUrl("choice-posts-here");
const QUESTION = "Which office would you work from?";
const ASKS = { name: "ac_ask_user", arguments: { question: QUESTION, draft: "The main office." } };
const ANSWER = "The one by the orchard.";
/** The turn after the stop, which asks about the site of the form. */
const NEXT = { calls: firstTurnCalls(FORM) };
const WORDS = "Lead with the map work.";
const LANGUAGES = ["en", "ar"] as const;

const sent = () => forms.requests.filter((request) => request.submit).length;

/** A made-up agent that takes no stop, and the pid of each program it runs once it was started. */
function stubborn(name: string) {
  const folder = join(freshFolder(`${name}-agent`), "pids");
  mkdirSync(folder);
  return {
    program: plantAgent(folder, process.execPath),
    pids: () => pidsOnce(folder),
    /** Each of its programs ends once the folder is gone, so a test that fails leaves none. */
    clear: () => rmSync(folder, { recursive: true, force: true }),
  };
}

/** Which of the programs `pids` still run. */
const running = (pids: readonly number[]) =>
  pids.filter((pid) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const notice = (page: Page) => page.locator("[data-part=ignores-stop]");

/** Presses Stop, and waits until Force stop has its place. */
async function stopUnheard(page: Page, say: Say) {
  await button(page, say("composer.stop")).click({ timeout: STEP_MS });
  const force = button(page, say("composer.forceStop"));
  await shown(force, { timeout: STEP_MS });
  return force;
}

/** Keeps the page in light and in dark as `name`. */
async function inBoth(page: Page, name: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await attachmentShot(page, join(shots, `${name}-${colorScheme}.png`));
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** The box with Force stop: what it says, that Stop is gone, and that a message still queues. */
async function offersForce(page: Page, say: Say) {
  const says = await notice(page).innerText();
  assert.ok(says.includes(say("composer.ignoresStop")));
  assert.ok(says.includes(say("composer.ignoresStopHelp")));
  assert.equal(await button(page, say("composer.stop")).count(), 0);
  const field = page.getByRole("textbox", { name: say("composer.label") });
  await field.fill(WORDS);
  await shown(button(page, say("composer.queue")));
  assert.equal(await button(page, say("composer.forceStop")).count(), 1);
  await field.fill("");
}

for (const language of LANGUAGES)
  void test(
    `in ${language}, Force stop takes the place of an unanswered Stop, ends the agent's programs alone, and the next turn starts a new agent`,
    LIMIT,
    async () => {
      const [mine, other] = [stubborn(`force-${language}`), stubborn(`other-${language}`)];
      const theirs = spawn(other.program, { stdio: "ignore" });
      const calls = firstTurnCalls(FORM).slice(0, 3);
      const turns = [{ calls, waits: true, program: mine.program }, NEXT];
      const app = await appWith(`force-stop-${language}`, language, turns);
      const { page, userData } = app;
      const say = messagesOf(language);
      try {
        await send(page, say, LINK);
        const title = page.getByRole("heading", { name: "Garden Planner Engineer" });
        await shown(title, { timeout: STEP_MS });
        const [mineRun, othersRun] = [await mine.pids(), await other.pids()];
        const force = await stopUnheard(page, say);
        await offersForce(page, say);
        await inBoth(page, `offered-${language}`);
        assert.deepEqual(running(mineRun), mineRun, "The agent answered Stop");
        await force.click();
        await shown(page.getByText(say("run.ended.forced"), { exact: true }), { timeout: STEP_MS });
        assert.deepEqual(running(mineRun), []);
        assert.deepEqual(running(othersRun), othersRun);
        assert.equal(theirs.exitCode, null);
        // The box is as it is after any stop.
        assert.equal(await force.count(), 0);
        assert.equal(await notice(page).innerText(), "");
        await inBoth(page, `ended-${language}`);
        await button(page, say("run.tryAgain")).click();
        await siteCard(page, say, FORM);
        assert.equal((await endings(page))[0], "ended: byPerson");
        // The new agent starts from the link, as any does before the person confirmed the site.
        assert.deepEqual(
          toldData(userData).map((data) => data.includes(LINK)),
          [true, true],
        );
      } finally {
        mine.clear();
        other.clear();
        await app.close();
      }
    },
  );

for (const language of LANGUAGES)
  void test(
    `in ${language}, a form held before a Force stop is sent only by the person, who has the tab`,
    LIMIT,
    async () => {
      const agent = stubborn(`force-held-${language}`);
      const fill = {
        calls: [read, choose("Start date", "March")],
        waits: true,
        program: agent.program,
      };
      const app = await appWith(
        `force-held-${language}`,
        language,
        turnsIn(language, POSTS, [fill]),
      );
      const { page } = app;
      const say = messagesOf(language);
      const site = new URL(POSTS).host;
      const before = sent();
      try {
        await toFill(page, say, POSTS);
        const card = page.getByRole("article").filter({ hasText: say("feed.held", { site }) });
        await shown(card, { timeout: STEP_MS });
        const pids = await agent.pids();
        await (await stopUnheard(page, say)).click();
        await untilEnded(page, "ended: byPerson");
        assert.deepEqual(running(pids), []);
        assert.equal(await button(page, say("browser.takeControl")).count(), 0);
        assert.equal(await browserBar(page).count(), 1);
        assert.equal(sent(), before);
        await inBoth(page, `held-${language}`);
        await card.getByRole("button", { name: say("feed.sendIt") }).click();
        await shown(page.getByText(say("feed.heldSent", { site })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        agent.clear();
        await app.close();
      }
    },
  );

void test(
  "a question asked before a Force stop takes an answer, which a new agent hears after Hand back",
  LIMIT,
  async () => {
    const agent = stubborn("force-question");
    const asks = { calls: [read, ASKS], waits: true, program: agent.program };
    const turns = turnsIn("en", FORM, [asks, { calls: [read] }]);
    const app = await appWith("force-question", "en", turns);
    const { page, userData } = app;
    const say = messagesOf("en");
    try {
      await toFill(page, say, FORM, "question");
      const question = page.locator("article").filter({ hasText: QUESTION });
      await shown(question, { timeout: STEP_MS });
      const pids = await agent.pids();
      await (await stopUnheard(page, say)).click();
      await untilEnded(page, "ended: byPerson");
      assert.deepEqual(running(pids), []);
      const before = toldData(userData).length;
      await question.getByRole("textbox", { name: say("question.answer") }).fill(ANSWER);
      await question.getByRole("button", { name: say("question.send") }).click();
      // As after any Stop of a fill, the tab is the person's until they give it back.
      await shown(question.getByText(ANSWER), { timeout: STEP_MS });
      await browserBar(page)
        .getByRole("button", { name: say("browser.handBack") })
        .click();
      // The new agent hears the application's record: the job, its form and what the person answered.
      const told = await until("task of the new agent", () => toldData(userData)[before]);
      for (const kept of [JOB.role, FORM, ANSWER])
        assert.ok(told.includes(kept), `${kept} in ${told}`);
    } finally {
      agent.clear();
      await app.close();
    }
  },
);

void test("the next application of the line starts after a Force stop", LIMIT, async () => {
  const agent = stubborn("force-line");
  const calls = firstTurnCalls(FORM).slice(0, 3);
  const app = await appWith("force-line", "en", [
    { calls, waits: true, program: agent.program },
    NEXT,
  ]);
  const { page } = app;
  const say = messagesOf("en");
  try {
    await send(page, say, LINK);
    const pids = await agent.pids();
    const first = shownId(page);
    await page
      .getByRole("navigation", { name: say("frame.workingOn") })
      .getByRole("button", { name: say("start.newApplication"), exact: true })
      .click();
    await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
    await send(page, say, `${LINK}?next`);
    const waits = page.locator("[data-part=waits-in-line]");
    await shown(waits, { timeout: STEP_MS });
    const next = shownId(page);
    await page.locator(`nav a[href$='workspace/${first}']`).click();
    await (await stopUnheard(page, say)).click();
    await untilEnded(page, "ended: byPerson");
    assert.deepEqual(running(pids), []);
    await until("turn of the next application", async () => {
      const view = await page.evaluate((id) => window.applycalm.getJob(id), next);
      return view.runs.length > 0 || undefined;
    });
  } finally {
    agent.clear();
    await app.close();
  }
});

void test("the app quits past an agent that does not answer its stop", LIMIT, async () => {
  const agent = stubborn("force-quit");
  const calls = firstTurnCalls(FORM).slice(0, 3);
  const app = await appWith("force-quit", "en", [{ calls, waits: true, program: agent.program }]);
  const { page, userData } = app;
  const say = messagesOf("en");
  try {
    await send(page, say, LINK);
    const pids = await agent.pids();
    await button(page, say("composer.stop")).click({ timeout: STEP_MS });
    const id = Number(shownId(page));
    await page.evaluate(() => {
      setTimeout(() => {
        window.close();
      }, 0);
    });
    await app.quits();
    assert.deepEqual(running(pids), []);
    const layer = storageLayer(join(userData, "workspace"));
    const runs = await Effect.runPromise(Effect.provide(runsOf(id), layer));
    const last = runs.at(-1)?.events.at(-1);
    assert.equal(last?.kind === "ended" && last.reason, "byPerson");
  } finally {
    agent.clear();
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);

// A turn that stops before Codex starts never used the tab, so the form a page sent before it stays
// held, and Send it still sends it once (ARCHITECTURE §4.4). So does a turn whose Codex fails
// before it hands the agent the task (Next 325), and a turn with no tool on the tab, such as another
// application's tailoring. A turn whose Codex starts with the tab's tools drops the form, even
// before it reads the page, and so does another application's turn that takes the tab.
// Another application's turn its provider check stops takes nothing over, so the form stays held.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts held-turn-stop
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, fitCard, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import {
  choose,
  handoff,
  read,
  browserBar,
  SUMMARY,
  TAILOR_TURN,
  tabPage,
  toFill,
  turnsIn,
} from "./fill-steps.ts";
import { breakProvider, firstTurnCalls, send, shownId, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// The job link is the form's own page, whose script sends the form once a start date is chosen.
const FORM = forms.pageUrl("choice-posts-here");
const SITE = new URL(FORM).host;
// Made-up data only (AGENTS.md, rule 8).
const WHEN = "When could you start at Orchard Lane?";
const ASK_WHEN = { name: "ac_ask_user", arguments: { question: WHEN, draft: "In March." } };
const ASKS_TURN = { calls: [read, choose("Start date", "March"), ASK_WHEN] };
const LEFT = "I chose March as your start date. The page wants to send the form: send it yourself.";
const CHOICE_TURN = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
};
// A turn that starts Codex but only asks the person something, with no read of the page.
const ASKS_ONLY_TURN = {
  calls: [
    {
      name: "ac_ask_user",
      arguments: { question: "Which office would you work from?", draft: "The main office." },
    },
  ],
};
const NEXT_TURN = {
  calls: [read, handoff("button_needs_human", "Nothing more to fill. Press Send when ready.")],
};
// A page that sends its form only when the test runs its script, here while a harness starts.
const LATE = forms.pageUrl("choice-posts-later");

/** The files of a turn whose harness waits to start: the one it makes, and the one it waits for. */
function startFiles(name: string) {
  const folder = freshFolder(name);
  return { startAsked: join(folder, "asked"), startsWhen: join(folder, "start") };
}

/** Waits until the scripted harness made `asked`, as its turn's tools are up and it starts. */
async function harnessStarting(asked: string) {
  const deadline = Date.now() + STEP_MS;
  while (!existsSync(asked)) {
    if (Date.now() > deadline) throw new Error("The next turn's harness did not start");
    await setImmediate();
  }
}
const ASKS_LATE_TURN = { calls: [read, choose("Start date", "March"), ASK_WHEN] };
// A turn whose Codex refuses to start, as its setup names a provider the person hasn't confirmed.
const REFUSED_TURN = { calls: [], unconfirmedProvider: "https://llm.example.com/v1" };

const sent = () => forms.requests.filter((request) => request.submit).length;

/** Whether each form application `id` held, and that has ended, was sent. */
async function endsOf(page: Page, id: string): Promise<boolean[]> {
  const view = await page.evaluate((application) => window.applycalm.getJob(application), id);
  return view.runs
    .flatMap((run) => run.events)
    .flatMap((event) => (event.kind === "heldEnded" ? [event.sent] : []));
}

/** Reads application `id` until a form it held ended, and gives whether each that ended was sent. */
async function heldEnds(page: Page, id: string): Promise<boolean[]> {
  const deadline = Date.now() + STEP_MS;
  const ends = async (): Promise<boolean[]> => {
    const each = await endsOf(page, id);
    if (each.length > 0) return each;
    if (Date.now() > deadline) throw new Error("No form the application held ended in time");
    return ends();
  };
  return ends();
}

/** Leaves the open application for the list, and opens application `id` again, as the person does. */
async function openAgain(page: Page, id: string): Promise<void> {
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
    `in ${language}, a fill turn that stops before Codex starts keeps the held form, and Send it sends it once`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASKS_TURN, NEXT_TURN]);
      const app = await appWith(`held-turn-stop-${language}`, language, turns);
      const say = messagesOf(language);
      const before = sent();
      try {
        await toFill(app.page, say, FORM, "question");
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        const mend = breakProvider(app.userData);
        const question = app.page.locator("article").filter({ hasText: say("question.title") });
        await question.getByRole("textbox", { name: say("question.answer") }).fill("In March.");
        await question.getByRole("button", { name: say("question.send") }).click();
        await shown(app.page.getByText(say("run.ended.stopped")), { timeout: STEP_MS });
        assert.equal(await app.page.getByText(say("feed.heldNotSent", { site: SITE })).count(), 0);
        mend();
        await card.getByRole("button", { name: say("feed.sendIt") }).click();
        await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a fill turn whose Codex fails before its turn starts keeps the held form, and Send it sends it once`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASKS_TURN, REFUSED_TURN]);
      const app = await appWith(`held-refused-${language}`, language, turns);
      const say = messagesOf(language);
      const before = sent();
      try {
        await toFill(app.page, say, FORM, "question");
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        const id = shownId(app.page);
        const question = app.page.locator("article").filter({ hasText: WHEN });
        await question.getByRole("textbox", { name: say("question.answer") }).fill("In March.");
        await question.getByRole("button", { name: say("question.send") }).click();
        const yes = app.page.getByRole("button", { name: say("import.providerYes") });
        await shown(yes, { timeout: STEP_MS });
        // Codex stopped before the agent had the task, so no turn used the tab.
        assert.deepEqual(await endsOf(app.page, id), []);
        await card.getByRole("button", { name: say("feed.sendIt") }).click();
        await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a form the page sends while the fill turn's harness starts stays held, and Send it sends it once`,
    LIMIT,
    async () => {
      const files = startFiles(`held-starting-cue-${language}`);
      const done = "Nothing more to fill.";
      const starting = { calls: [], ...files, says: done };
      const turns = turnsIn(language, LATE, [ASKS_LATE_TURN, starting]);
      const app = await appWith(`held-starting-${language}`, language, turns);
      const say = messagesOf(language);
      const before = sent();
      try {
        await toFill(app.page, say, LATE, "question");
        const id = shownId(app.page);
        const question = app.page.locator("article").filter({ hasText: WHEN });
        await question.getByRole("textbox", { name: say("question.answer") }).fill("In March.");
        await question.getByRole("button", { name: say("question.send") }).click();
        // The next turn's tools are up, and its harness waits to start.
        await harnessStarting(files.startAsked);
        await tabPage(app, LATE).evaluate(() => document.querySelector("form")?.requestSubmit());
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        writeFileSync(files.startsWhen, "");
        await shown(app.page.getByText(done), { timeout: STEP_MS });
        // The form gave the tab to the person before the agent had the task, so it stays theirs.
        assert.deepEqual(await endsOf(app.page, id), []);
        await card.getByRole("button", { name: say("feed.sendIt") }).click();
        await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, Send it while the fill turn's harness starts gives the person the tab, and the form goes once`,
    LIMIT,
    async () => {
      const files = startFiles(`held-send-starting-cue-${language}`);
      const done = "Nothing more to fill.";
      const starting = { calls: [read], ...files, says: done };
      const turns = turnsIn(language, FORM, [ASKS_TURN, starting]);
      const app = await appWith(`held-send-starting-${language}`, language, turns);
      const say = messagesOf(language);
      const before = sent();
      try {
        await toFill(app.page, say, FORM, "question");
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        const question = app.page.locator("article").filter({ hasText: WHEN });
        await question.getByRole("textbox", { name: say("question.answer") }).fill("In March.");
        await question.getByRole("button", { name: say("question.send") }).click();
        // The next turn's tools are up and drive the tab, and its harness waits to start.
        await harnessStarting(files.startAsked);
        const take = browserBar(app.page).getByRole("button", { name: say("browser.takeControl") });
        await shown(take, { timeout: STEP_MS });
        await card.getByRole("button", { name: say("feed.sendIt") }).click();
        await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        // The person acted on the tab, so the turn finds it theirs once its harness starts.
        await shown(take, { state: "hidden", timeout: STEP_MS });
        writeFileSync(files.startsWhen, "");
        await shown(app.page.getByText(done), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, another application's turn its provider check stops keeps the held form, and Send it sends it once`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [CHOICE_TURN]);
      const app = await appWith(`held-other-stop-${language}`, language, turns);
      const say = messagesOf(language);
      const before = sent();
      try {
        await toFill(app.page, say, FORM, "handoff");
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        const id = shownId(app.page);
        const mend = breakProvider(app.userData);
        await app.page.evaluate(() => {
          location.hash = "#workspace";
        });
        await send(app.page, say, forms.pageUrl("employer"));
        await shown(app.page.getByText(say("run.ended.stopped")), { timeout: STEP_MS });
        // The turn that stopped took nothing over, so the first application still holds its form.
        assert.deepEqual(await endsOf(app.page, id), []);
        mend();
        await openAgain(app.page, id);
        await card.getByRole("button", { name: say("feed.sendIt") }).click();
        await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a fill turn that starts Codex drops the held form unsent, though it only asks the person`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [ASKS_TURN, ASKS_ONLY_TURN]);
      const app = await appWith(`held-asks-only-${language}`, language, turns);
      const say = messagesOf(language);
      const before = sent();
      try {
        await toFill(app.page, say, FORM, "question");
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        const id = shownId(app.page);
        const question = app.page.locator("article").filter({ hasText: WHEN });
        await question.getByRole("textbox", { name: say("question.answer") }).fill("In March.");
        await question.getByRole("button", { name: say("question.send") }).click();
        await shown(app.page.getByText("Which office would you work from?"), { timeout: STEP_MS });
        // Codex had the tab from its start, so the form dropped before the agent asked anything.
        assert.deepEqual(await heldEnds(app.page, id), [false]);
        assert.equal(await card.count(), 0, "the card gives way to its line");
        assert.equal(sent(), before);
      } finally {
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, another application's tailoring turn keeps the held form, as it has no tool on the tab`,
    LIMIT,
    async () => {
      const other = forms.pageUrl("employer");
      // The other application reaches its fit card first, and its tailoring turn comes last.
      const toForm = turnsIn(language, FORM, [CHOICE_TURN]).slice(1);
      const first = [importTurn(language), { calls: firstTurnCalls(other) }, FIT_TURN];
      const app = await appWith(`held-other-tailor-${language}`, language, [
        ...first,
        ...toForm,
        TAILOR_TURN,
      ]);
      const { page } = app;
      const say = messagesOf(language);
      const before = sent();
      try {
        await importCvs(page);
        await toFitCard(page, say, { link: other, form: other });
        const tailoring = shownId(page);
        await page.evaluate(() => {
          location.hash = "#workspace";
        });
        const fit = await toFitCard(page, say, { link: FORM, form: FORM });
        await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
        await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
        const feed = page.locator("[data-part=feed]");
        await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
        await untilKind(page, "handoff");
        const card = page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        const holding = shownId(page);
        await openAgain(page, tailoring);
        const otherFit = await fitCard(page, say);
        await otherFit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
        await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
        // Codex started for the tailoring turn before it proposed the summary, and nothing ended.
        assert.deepEqual(await endsOf(page, holding), []);
        await openAgain(page, holding);
        await card.getByRole("button", { name: say("feed.sendIt") }).click({ timeout: STEP_MS });
        await shown(page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);

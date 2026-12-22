// Another application's turn takes the tab only once its harness hands the agent the task, so one
// whose Codex fails before that leaves the first application's held form held, and Send it still
// sends it once (ARCHITECTURE §4.4, Next 334). That form stays the first application's, so its move
// out of work drops it unsent, and the tab goes back to it, so Review the form shows it. While the
// other turn starts, its harness may hand its agent the tab at any moment, so Send it sends nothing
// until that turn ends, and its card says why (Next 340). So does a form held in a tab a page
// opened, which that turn drops once its agent has the task (Next 342).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts held-other-start
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, shownWhen, STEP_MS, watchFront } from "./app.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { choose, handoff, read, tabPage, toFill, turnsIn } from "./fill-steps.ts";
import { send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// The job link is the form's own page, whose script sends the form once a start date is chosen.
const FORM = forms.pageUrl("choice-posts-here");
const SITE = new URL(FORM).host;
// Made-up data only (AGENTS.md, rule 8).
const LEFT = "I chose March as your start date. The page wants to send the form: send it yourself.";
const CHOICE_TURN = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
};
// A turn that reads the form and leaves its start date to the person, so the page sends nothing.
const READ_TURN = {
  calls: [read, handoff("button_needs_human", "I read the form. Choose your start date yourself.")],
};
// A turn whose Codex refuses to start, as its setup names a provider the person hasn't confirmed.
const REFUSED_TURN = { calls: [], unconfirmedProvider: "https://llm.example.com/v1" };

const sent = () => forms.requests.filter((request) => request.submit).length;
const shots = join(import.meta.dirname, "../../dist/e2e/held-other-start");
mkdirSync(shots, { recursive: true });

/** Waits until the file `path` exists, as a scripted harness makes it once its turn's tools are up. */
async function untilMade(path: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  while (!existsSync(path)) {
    if (Date.now() > deadline) throw new Error("The other turn's harness did not start");
    await setImmediate();
  }
}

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

/** The forms application `id` held, by the notes its runs keep. */
async function heldOf(page: Page, id: string): Promise<string[]> {
  const view = await page.evaluate((application) => window.applycalm.getJob(application), id);
  return view.runs
    .flatMap((run) => run.events)
    .flatMap((event) => (event.kind === "held" ? [event.form] : []));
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

/**
 * Holds the form of the first application, then starts another whose Codex refuses to start, and
 * gives the first application's id once the other's turn asks about its provider.
 */
async function otherRefused(page: Page, say: Say): Promise<string> {
  await toFill(page, say, FORM, "handoff");
  const card = page.getByRole("article").filter({ hasText: say("feed.held", { site: SITE }) });
  await shown(card, { timeout: STEP_MS });
  const id = shownId(page);
  await page.evaluate(() => {
    location.hash = "#workspace";
  });
  await send(page, say, forms.pageUrl("employer"));
  await shown(page.getByRole("button", { name: say("import.providerYes") }), { timeout: STEP_MS });
  return id;
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, another application's turn whose Codex fails before its turn starts keeps the held form, and Send it sends it once`,
    LIMIT,
    async () => {
      const turns = [...turnsIn(language, FORM, [CHOICE_TURN]), REFUSED_TURN];
      const app = await appWith(`held-other-refused-${language}`, language, turns);
      const say = messagesOf(language);
      const before = sent();
      try {
        const id = await otherRefused(app.page, say);
        // The other application's Codex stopped before its agent had the task, so the form stays.
        assert.deepEqual(await endsOf(app.page, id), []);
        await openAgain(app.page, id);
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await card.getByRole("button", { name: say("feed.sendIt") }).click({ timeout: STEP_MS });
        await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "in en, a form another application's failed start left held drops unsent when its own application leaves work",
  LIMIT,
  async () => {
    const turns = [...turnsIn("en", FORM, [CHOICE_TURN]), REFUSED_TURN];
    const app = await appWith("held-other-refused-moved", "en", turns);
    const say = messagesOf("en");
    const before = sent();
    try {
      const id = await otherRefused(app.page, say);
      assert.deepEqual(await endsOf(app.page, id), []);
      await openAgain(app.page, id);
      // A handoff leaves the application at work but not ready, so Move to, not Mark as applied.
      await app.page.locator('header [data-part="status"]').click();
      await app.page.getByRole("option", { name: say("status.archived") }).click();
      assert.deepEqual(await heldEnds(app.page, id), [false]);
      assert.equal(sent(), before);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, Review the form after the other's failed start shows the first application's form",
  LIMIT,
  async () => {
    const turns = [...turnsIn("en", FORM, [CHOICE_TURN]), REFUSED_TURN];
    const app = await appWith("held-other-review", "en", turns);
    try {
      const id = await otherRefused(app.page, messagesOf("en"));
      // The other application's agent never had the task, so the tab is the first's again, and
      // so is a form, a download or a new tab its page makes.
      const shows = await app.page.evaluate((of) => window.applycalm.reviewForm(of), id);
      assert.equal(shows, true);
      assert.deepEqual(await endsOf(app.page, id), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, Send it on the held form while another application's harness starts sends nothing, and that turn drops it",
  LIMIT,
  async () => {
    const folder = freshFolder("held-other-starting-cue");
    const files = { startAsked: join(folder, "asked"), startsWhen: join(folder, "start") };
    const turns = [...turnsIn("en", FORM, [CHOICE_TURN]), { calls: [], ...files }];
    const app = await appWith("held-other-starting", "en", turns);
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "handoff");
      // The form is held before the other application starts, as in otherRefused.
      const card = app.page
        .getByRole("article")
        .filter({ hasText: say("feed.held", { site: SITE }) });
      await shown(card, { timeout: STEP_MS });
      const id = shownId(app.page);
      await app.page.evaluate(() => {
        location.hash = "#workspace";
      });
      await send(app.page, say, forms.pageUrl("employer"));
      // The other application's tools are up, and its harness waits to start.
      await untilMade(files.startAsked);
      // The form is still held as the other turn's tools are up, so Send it has a form to refuse.
      assert.deepEqual(await endsOf(app.page, id), []);
      const [form] = await heldOf(app.page, id);
      assert.ok(form !== undefined, "The held form has no note to press Send it on");
      // The card's Send it, awaited until its handler is done, so a form it let go is on its way
      // before the other turn starts (council on PR 357).
      const press = { application: id, form };
      await app.page.evaluate((given) => window.applycalm.sendHeldForm(given), press);
      writeFileSync(files.startsWhen, "");
      assert.deepEqual(await heldEnds(app.page, id), [false]);
      assert.equal(sent(), before);
    } finally {
      await app.close();
    }
  },
);

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  void test(
    `in ${language}, the held form's card says why Send it waits while another application's harness starts, and Send it works once that start stops`,
    LIMIT,
    async () => {
      const folder = freshFolder(`held-other-waits-${language}`);
      const files = { startAsked: join(folder, "asked"), startsWhen: join(folder, "start") };
      const turns = [...turnsIn(language, FORM, [CHOICE_TURN]), { calls: [], ...files }];
      const app = await appWith(`held-other-waits-${language}`, language, turns, appearance);
      const say = messagesOf(language);
      const before = sent();
      try {
        await setPageSize(app.page, { width: 1280, height: 768 });
        await toFill(app.page, say, FORM, "handoff");
        const card = app.page
          .getByRole("article")
          .filter({ hasText: say("feed.held", { site: SITE }) });
        await shown(card, { timeout: STEP_MS });
        // Another application starts while this one's feed is on screen, which says so at once.
        const link = forms.pageUrl("employer");
        const started = await app.page.evaluate(
          (job) => window.applycalm.startJob(job, { provider: "codex", model: null }),
          link,
        );
        if (started.kind !== "started") throw new Error("The other application did not start");
        await untilMade(files.startAsked);
        const waits = card.getByText(say("feed.heldWaits"), { exact: true });
        await shown(waits, { timeout: STEP_MS });
        const press = card.getByRole("button", { name: say("feed.sendIt") });
        assert.equal(await press.isDisabled(), true);
        await attachmentShot(app.page, join(shots, `waits-${language}.png`));
        // Stopping the other start gives the tab back, and the card shown says so at once.
        await app.page.evaluate((job) => window.applycalm.stopJob(job), started.application);
        await shownWhen(
          app.page,
          ({ note }) => !(document.body.textContent ?? "").includes(String(note)),
          { note: say("feed.heldWaits") },
          { timeout: STEP_MS },
        );
        assert.equal(await press.isDisabled(), false);
        await press.click({ timeout: STEP_MS });
        await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
        assert.equal(sent(), before + 1);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "in en, a form held in a tab a page opened waits while another application's harness starts, and that turn drops it",
  LIMIT,
  async () => {
    const folder = freshFolder("held-other-child-cue");
    const files = { startAsked: join(folder, "asked"), startsWhen: join(folder, "start") };
    const turns = [...turnsIn("en", FORM, [READ_TURN]), { calls: [], ...files }];
    const app = await appWith("held-other-child", "en", turns);
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "handoff");
      const id = shownId(app.page);
      // The first application's page opens a tab of its own, and that tab's page sends its form.
      const tab = tabPage(app, FORM);
      const opened = tab.waitForEvent("popup", { timeout: STEP_MS });
      await tab.evaluate(() => {
        window.open("/choice-posts-here", "helper");
      });
      const popup = await opened;
      await popup.waitForLoadState("domcontentloaded", { timeout: STEP_MS });
      await popup.evaluate(() => document.querySelector("form")?.requestSubmit());
      const card = app.page
        .getByRole("article")
        .filter({ hasText: say("feed.held", { site: SITE }) });
      await shown(card, { timeout: STEP_MS });
      const link = forms.pageUrl("employer");
      const started = await app.page.evaluate(
        (job) => window.applycalm.startJob(job, { provider: "codex", model: null }),
        link,
      );
      if (started.kind !== "started") throw new Error("The other application did not start");
      await untilMade(files.startAsked);
      await shown(card.getByText(say("feed.heldWaits"), { exact: true }), { timeout: STEP_MS });
      const press = card.getByRole("button", { name: say("feed.sendIt") });
      assert.equal(await press.isDisabled(), true);
      // The other harness hands its agent the task, so its turn takes the tab and drops the form.
      writeFileSync(files.startsWhen, "");
      assert.deepEqual(await heldEnds(app.page, id), [false]);
      // The card on screen hears of the drop once its end is noted, and says not sent.
      const notSent = say("feed.heldNotSent", { site: SITE });
      await shown(app.page.getByText(notSent), { timeout: STEP_MS });
      assert.equal(sent(), before);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

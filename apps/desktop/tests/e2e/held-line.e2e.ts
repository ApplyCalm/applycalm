// A form a page sends during a fill turn, in the real app (ARCHITECTURE §4.4): ApplyCalm holds it,
// and its line in the feed offers Send it, which sends that same form once, as the owner chose on
// 2026-12-04. Hand back, any turn that uses the tab, a move out of work and a closed posting each
// drop it unsent. The act's own answer is best effort, so it is not checked.
import assert from "node:assert/strict";
import { readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, startApp, watchFront } from "./app.ts";
import { appWith, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import {
  browserBar,
  choose,
  handoff,
  read,
  SUMMARY,
  tabPage,
  toFill,
  turnsIn,
} from "./fill-steps.ts";
import { firstTurnCalls, heard, send, shownId, siteCard, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// The job link is the form's own page, whose script sends the form once a start date is chosen.
const FORM = forms.pageUrl("choice-posts-here");
const SITE = new URL(FORM).host;
const LEFT = "I chose March as your start date. The page wants to send the form: send it yourself.";
const AGAIN = "Nothing more to fill. Press Send on the form when you are ready.";
const CHOICE_TURN = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
};
const NEXT_TURN = { calls: [read, handoff("button_needs_human", AGAIN)] };
// Made-up data only (AGENTS.md, rule 8).
const WHEN = "When could you start at Orchard Lane?";
const ASKS_TURN = {
  calls: [
    read,
    choose("Start date", "March"),
    { name: "ac_ask_user", arguments: { question: WHEN, draft: "In March." } },
  ],
};

// The form server serves every test of this file, so each counts the forms sent since it began.
const sent = () => forms.requests.filter((request) => request.submit).length;

/** The card of the form the page tried to send, once the feed shows it. */
async function heldCard(page: Page, say: Say) {
  const card = page.getByRole("article").filter({ hasText: say("feed.held", { site: SITE }) });
  await shown(card, { timeout: STEP_MS });
  return card;
}

void test(
  "in en, a form the page sends after the agent's choice is held, and Send it sends that form once",
  LIMIT,
  async () => {
    const app = await appWith("held-send", "en", turnsIn("en", FORM, [CHOICE_TURN]));
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "handoff");
      const card = await heldCard(app.page, say);
      // Chromium holds every read of a tab while it holds a form (§4.4), so only the feed is read.
      assert.equal(sent(), before);
      await card.getByRole("button", { name: say("feed.sendIt") }).click();
      await shown(app.page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
      assert.equal(sent(), before + 1);
      assert.equal(await card.count(), 0, "the card gives way to its line");
    } finally {
      await app.close();
    }
  },
);

void test(
  "in ar, Hand back drops the held form: its line says not sent, the site gets nothing, and the fill goes on",
  LIMIT,
  async () => {
    const turns = turnsIn("ar", FORM, [CHOICE_TURN, NEXT_TURN]);
    const app = await appWith("held-hand-back-ar", "ar", turns);
    const say = messagesOf("ar");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "handoff");
      const card = await heldCard(app.page, say);
      await browserBar(app.page)
        .getByRole("button", { name: say("browser.handBack") })
        .click();
      await shown(app.page.getByText(say("feed.heldNotSent", { site: SITE })), {
        timeout: STEP_MS,
      });
      await shown(app.page.getByText(AGAIN), { timeout: STEP_MS });
      assert.equal(await card.count(), 0, "the card gives way to its line");
      assert.equal(sent(), before);
      // The form dropped, the tab reads again.
      assert.equal(await tabPage(app, FORM).locator("#start").inputValue(), "March");
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const) {
  void test(
    "Hand back cancels the held form even if its save fails in " + language,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [CHOICE_TURN]);
      const app = await appWith("held-back-error-" + language, language, turns);
      const { page, userData } = app;
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const say = messagesOf(language);
      const before = sent();
      const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
      try {
        await toFill(page, say, FORM, "handoff");
        const card = await heldCard(page, say);
        const back = browserBar(page).getByRole("button", { name: say("browser.handBack") });
        await shown(back);
        db.exec("PRAGMA busy_timeout = 5000");
        db.exec(`CREATE TRIGGER refuse_hand_back BEFORE UPDATE OF status ON applications
      WHEN NEW.status = 'in_progress' BEGIN SELECT RAISE(ABORT, 'Hand back refused'); END`);
        await back.click();
        await shown(page.locator('[data-part="error-notice"]'));
        await shown(page.getByText(say("feed.heldNotSent", { site: SITE })));
        await shown(back);
        assert.equal(await card.count(), 0);
        assert.equal(sent(), before);
        assert.equal(await tabPage(app, FORM).locator("#start").inputValue(), "March");
        assert.deepEqual(errors, []);
        assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 1);
        const log = join(userData, "expected.log");
        renameSync(join(userData, "logs", "errors.log"), log);
        assert.match(readFileSync(log, "utf8"), / jobAction\n.*Hand back refused/s);
      } finally {
        db.close();
        await app.close();
      }
    },
  );
}

void test(
  "in en, the fill turn an answer starts drops the held form: its line says not sent, and the site gets nothing",
  LIMIT,
  async () => {
    const turns = turnsIn("en", FORM, [ASKS_TURN, NEXT_TURN]);
    const app = await appWith("held-next-turn", "en", turns);
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "question");
      const card = await heldCard(app.page, say);
      // No Hand back: the answer alone starts the next fill turn.
      const question = app.page.locator("article").filter({ hasText: say("question.title") });
      await question.getByRole("textbox", { name: say("question.answer") }).fill("In March.");
      await question.getByRole("button", { name: say("question.send") }).click();
      await shown(app.page.getByText(say("feed.heldNotSent", { site: SITE })), {
        timeout: STEP_MS,
      });
      await shown(app.page.getByText(AGAIN), { timeout: STEP_MS });
      assert.equal(await card.count(), 0, "the card gives way to its line");
      assert.equal(sent(), before);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in ar, a form Send it let go whose site gives no answer says so on its line",
  LIMIT,
  async () => {
    const unanswered = forms.pageUrl("choice-posts-unanswered");
    const turns = turnsIn("ar", unanswered, [CHOICE_TURN]);
    const app = await appWith("held-no-answer-ar", "ar", turns);
    const say = messagesOf("ar");
    const before = sent();
    try {
      await toFill(app.page, say, unanswered, "handoff");
      const card = await heldCard(app.page, say);
      assert.equal(sent(), before);
      await card.getByRole("button", { name: say("feed.sendIt") }).click();
      await shown(app.page.getByText(say("feed.heldNoAnswer", { site: SITE })), {
        timeout: STEP_MS,
      });
      assert.equal(await card.count(), 0, "the card gives way to its line");
      // The site had the form once, though its answer was not HTTP.
      assert.equal(sent(), before + 1);
    } finally {
      await app.close();
    }
  },
);

/** Reads the page until the form server has had `count` forms since it began. */
async function untilSent(page: Page, count: number): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const looks = async (): Promise<void> => {
    if (sent() >= count) return;
    if (Date.now() > deadline) throw new Error("The site had no form in time");
    // Each read of the page lets the form server take what has come.
    await page.evaluate(() => null);
    return looks();
  };
  return looks();
}

void test(
  "in en, a form Send it let go just before the app quit says the site gave no answer once the app starts again",
  LIMIT,
  async () => {
    const never = forms.pageUrl("choice-posts-never");
    const app = await appWith("held-let-go-quit", "en", turnsIn("en", never, [CHOICE_TURN]));
    const say = messagesOf("en");
    const before = sent();
    const id = await (async () => {
      try {
        await toFill(app.page, say, never, "handoff");
        const card = await heldCard(app.page, say);
        await card.getByRole("button", { name: say("feed.sendIt") }).click();
        // The site has the form and never answers it, so the app quits before any answer.
        await untilSent(app.page, before + 1);
        return shownId(app.page);
      } finally {
        await app.close();
      }
    })();
    const again = await startApp(app.userData, { language: "en", appearance: "light" });
    try {
      await openAgain(again.page, id);
      await shown(again.page.getByText(say("feed.heldNoAnswer", { site: SITE })), {
        timeout: STEP_MS,
      });
      assert.equal(sent(), before + 1);
    } finally {
      await again.close();
    }
  },
);

/** How a form noted as ended ended, in the engine's words. */
const endIn = (wasSent: boolean, noAnswer: true | undefined) =>
  noAnswer === true ? "noAnswer" : wasSent ? "sent" : "unsent";

/** Reads application `id` until a form it held ended, and gives how each that ended ended. */
async function untilHeldEnded(page: Page, id: string): Promise<string[]> {
  const deadline = Date.now() + STEP_MS;
  const ends = async (): Promise<string[]> => {
    const view = await page.evaluate((application) => window.applycalm.getJob(application), id);
    const each = view.runs
      .flatMap((run) => run.events)
      .flatMap((event) => (event.kind === "heldEnded" ? [endIn(event.sent, event.noAnswer)] : []));
    if (each.length > 0) return each;
    if (Date.now() > deadline) throw new Error("No form the application held ended in time");
    return ends();
  };
  return ends();
}

/** Leaves the open application for the list, and opens it again, as the person does. */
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

void test(
  "in en, a move out of work drops the held form unsent, and the site gets nothing",
  LIMIT,
  async () => {
    const app = await appWith("held-archived", "en", turnsIn("en", FORM, [CHOICE_TURN]));
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "handoff");
      await heldCard(app.page, say);
      const id = shownId(app.page);
      // A handoff leaves the application at work but not ready, so Move to, not Mark as applied.
      await app.page.locator('header [data-part="status"]').click();
      await app.page.getByRole("option", { name: say("status.archived") }).click();
      assert.deepEqual(await untilHeldEnded(app.page, id), ["unsent"]);
      assert.equal(sent(), before);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, a move between two statuses out of work keeps the form another application holds",
  LIMIT,
  async () => {
    const other = forms.pageUrl("employer");
    // The other application's first turn comes before the form's own, after the CVs' import.
    const [, ...toForm] = turnsIn("en", FORM, [CHOICE_TURN]);
    const turns = [importTurn("en"), { calls: firstTurnCalls(other) }, ...toForm];
    const app = await appWith("held-other-move", "en", turns);
    const { page } = app;
    const say = messagesOf("en");
    const before = sent();
    try {
      await importCvs(page);
      await send(page, say, other);
      await siteCard(page, say, other);
      const archived = shownId(page);
      await page.locator('header [data-part="status"]').click();
      await page.getByRole("option", { name: say("status.archived") }).click();
      const record = page.locator('section[data-part="record"]');
      await shown(record, { timeout: STEP_MS });
      await page.evaluate(() => {
        location.hash = "#workspace";
      });
      const fit = await toFitCard(page, say, { link: FORM, form: FORM });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      await page
        .locator("[data-part=feed]")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await untilKind(page, "handoff");
      await heldCard(page, say);
      const holding = shownId(page);
      await page.evaluate((application) => {
        location.hash = `#applications/${application}`;
      }, archived);
      await record.locator('[data-part="status"]').click({ timeout: STEP_MS });
      await page.getByRole("option", { name: say("status.interview") }).click();
      const moved = say("record.moved", { status: say("status.interview") });
      await shown(record.getByText(moved, { exact: true }), { timeout: STEP_MS });
      await openAgain(page, holding);
      const card = await heldCard(page, say);
      await card.getByRole("button", { name: say("feed.sendIt") }).click({ timeout: STEP_MS });
      await shown(page.getByText(say("feed.heldSent", { site: SITE })), { timeout: STEP_MS });
      assert.equal(sent(), before + 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, a posting that closed drops the held form unsent when the person opens the application again",
  LIMIT,
  async () => {
    const posting = `${FORM}?posting=held`;
    const app = await appWith("held-posting", "en", turnsIn("en", posting, [CHOICE_TURN]));
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, posting, "handoff");
      await heldCard(app.page, say);
      const id = shownId(app.page);
      forms.closePosting(posting);
      await openAgain(app.page, id);
      assert.deepEqual(await untilHeldEnded(app.page, id), ["unsent"]);
      assert.equal(sent(), before);
    } finally {
      await app.close();
    }
  },
);

void test(
  "in en, a new job's turn that reads its tab first leaves the held form waiting, and its read answers at once",
  LIMIT,
  async () => {
    const other = forms.pageUrl("employer");
    const newJob = { calls: [read, ...firstTurnCalls(other)] };
    const app = await appWith("held-new-job", "en", turnsIn("en", FORM, [CHOICE_TURN, newJob]));
    const say = messagesOf("en");
    const before = sent();
    try {
      await toFill(app.page, say, FORM, "handoff");
      await heldCard(app.page, say);
      const id = shownId(app.page);
      await app.page.evaluate(() => {
        location.hash = "#workspace";
      });
      await send(app.page, say, other);
      await siteCard(app.page, say, other);
      // A held form holds every read of its tab, so a read there would wait out its 10 seconds. The
      // form keeps that tab, and the new job's own shows no page before it opens the job, as the
      // read answers (ARCHITECTURE §4.1 and §4.5).
      const failed = heard(app.userData, "ac_browser_snapshot").filter(
        (reply) =>
          typeof reply === "object" &&
          reply !== null &&
          "isError" in reply &&
          reply.isError === true,
      );
      assert.equal(failed.length, 1);
      assert.match(JSON.stringify(failed), /The tab shows no page yet/u);
      const first = await app.page.evaluate((one) => window.applycalm.getJob(one), id);
      assert.equal(first.heldOpen.length, 1);
      assert.equal(sent(), before);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

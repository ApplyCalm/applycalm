// What a crash keeps though the database refused it: how a form the person sent ended, which the
// next start gives the feed (ARCHITECTURE §4.4; Next 354 and 355). And what the next start says of a
// form that still waited for Send it (Next 1431).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts crash-keeps
import assert from "node:assert/strict";
import { cpSync, existsSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setImmediate } from "node:timers/promises";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { HELD_JOURNAL } from "../../src/main/held-journal.ts";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { takeLog } from "./crash-steps.ts";
import { choose, handoff, read, toFill, turnsIn } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { shownId, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { isShut } from "./unseen.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const FORM = forms.pageUrl("choice-posts-here");
const SITE = new URL(FORM).host;
// Made-up data only (AGENTS.md, rule 8).
const LEFT = "I chose March as your start date. The page wants to send the form: send it yourself.";
const TURN = {
  calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
};

const sent = () => forms.requests.filter((request) => request.submit).length;

async function untilThere(file: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  while (!existsSync(file)) {
    if (Date.now() > deadline) throw new Error("The app kept no file in time");
    await setImmediate();
  }
}

/** Runs `sql` on the workspace of the app on `userData`, as the app itself runs or is closed. */
function runSql(userData: string, sql: string): void {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE), { timeout: STEP_MS });
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

// The database refuses the note of a form's end and nothing else, as a failing disk may.
const REFUSES = `CREATE TRIGGER refuses_ends BEFORE UPDATE ON agent_runs
  WHEN NEW.events_json LIKE '%heldEnded%' BEGIN SELECT RAISE(ABORT, 'made-up refusal'); END`;

const endsOf = (page: Page, id: string) =>
  page.evaluate(async (application) => {
    const { runs } = await window.applycalm.getJob(application);
    return runs
      .flatMap((run) => run.events)
      .flatMap((event) => (event.kind === "heldEnded" ? [event.sent] : []));
  }, id);

const heldCard = (page: Page, say: Say) =>
  page.getByRole("article").filter({ hasText: say("feed.held", { site: SITE }) });

/**
 * Copies to `left` the files of the app on `userData` as they lie on the disk now, which the app gets
 * no chance to tidy. A retry can rename the journal's next version away as this copies, so that file
 * is left out.
 */
function asCrashLeaves(userData: string, left: string): void {
  const passing = [join(userData, "logs"), join(userData, "workspace", `${HELD_JOURNAL}.new`)];
  cpSync(userData, left, {
    recursive: true,
    filter: (file) => !file.includes("Singleton") && !passing.includes(file) && !isShut(file),
  });
}

/** Opens the application `id` in the app as it starts again. */
const opens = (page: Page, id: string) =>
  page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);

/** Sends the form while the database refuses its end, and gives what a crash then leaves. */
async function crashed(language: "en" | "ar") {
  const app = await appWith(`crash-keeps-${language}`, language, turnsIn(language, FORM, [TURN]));
  const say = messagesOf(language);
  const left = freshFolder(`crash-left-${language}`);
  try {
    await toFill(app.page, say, FORM, "handoff");
    const card = heldCard(app.page, say);
    await shown(card, { timeout: STEP_MS });
    runSql(app.userData, REFUSES);
    await card.getByRole("button", { name: say("feed.sendIt") }).click();
    await untilThere(join(app.userData, "workspace", HELD_JOURNAL));
    asCrashLeaves(app.userData, left);
    runSql(app.userData, "DROP TRIGGER refuses_ends");
    // The app logs the refusal this test made, which its close would take for a flaw.
    await untilThere(join(app.userData, "logs", "errors.log"));
    assert.match(takeLog(app.userData, `crash-${language}`), /made-up refusal/);
    return { left, id: shownId(app.page) };
  } finally {
    await app.close();
  }
}

void test(
  "in ar, a crash keeps the answer to a sent form that the database refused",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const before = sent();
    const { left, id } = await crashed("ar");
    runSql(left, "DROP TRIGGER refuses_ends");
    const again = await startApp(left, { language: "ar", appearance: "light" });
    try {
      await opens(again.page, id);
      await shown(again.page.getByText(say("feed.heldSent", { site: SITE })), {
        timeout: STEP_MS,
      });
      assert.deepEqual(await endsOf(again.page, id), [true]);
      assert.equal(existsSync(join(left, "workspace", HELD_JOURNAL)), false);
      assert.equal(sent(), before + 1);
    } finally {
      await again.close();
    }
  },
);

void test(
  "in en, a form that waited for Send it as the app stopped is not sent, and its page is to be opened again",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const before = sent();
    // The turn ends with the form held, so the form alone waits on the person.
    const turns = turnsIn("en", FORM, [{ calls: [read, choose("Start date", "March")] }]);
    const app = await appWith("crash-held", "en", turns);
    const left = freshFolder("crash-held-left");
    /** What the application's row in the sidebar asks of the person. */
    const asks = (page: Page) =>
      page.locator("[data-part=sidebar] [data-next]").getByText(say("waiting.short.form"));
    let id = "";
    try {
      await toFill(app.page, say, FORM, "held");
      await shown(heldCard(app.page, say), { timeout: STEP_MS });
      await shown(asks(app.page), { timeout: STEP_MS });
      id = shownId(app.page);
      asCrashLeaves(app.userData, left);
    } finally {
      await app.close();
    }
    const again = await startApp(left, { language: "en", appearance: "light" });
    try {
      const { page } = again;
      await opens(page, id);
      // The line alone said so before too. What is new is that the form has its end.
      await untilKind(page, "heldEnded");
      await shown(page.getByText(say("feed.heldNotSent", { site: SITE })), { timeout: STEP_MS });
      await shown(asks(page), { timeout: STEP_MS });
      await shown(page.getByRole("button", { name: say("ready.openPage") }));
      assert.equal(await heldCard(page, say).count(), 0);
      assert.deepEqual(await endsOf(page, id), [false]);
      assert.equal(sent(), before, "the site got nothing");
    } finally {
      await again.close();
    }
  },
);

void test("the app stayed in the background", neverInFront);

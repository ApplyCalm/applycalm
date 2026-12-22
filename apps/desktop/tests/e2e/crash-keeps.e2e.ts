// What a crash keeps though the database refused it: how a form the person sent ended, which the
// next start gives the feed (ARCHITECTURE §4.4; Next 354 and 355).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts crash-keeps
import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setImmediate } from "node:timers/promises";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { HELD_JOURNAL } from "../../src/main/held-journal.ts";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { choose, handoff, read, toFill, turnsIn } from "./fill-steps.ts";
import { appWith } from "./fit-steps.ts";
import { shownId } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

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

/** Sends the form while the database refuses its end, and gives what a crash then leaves. */
async function crashed(language: "en" | "ar") {
  const app = await appWith(`crash-keeps-${language}`, language, turnsIn(language, FORM, [TURN]));
  const say = messagesOf(language);
  const left = freshFolder(`crash-left-${language}`);
  try {
    await toFill(app.page, say, FORM, "handoff");
    const card = app.page
      .getByRole("article")
      .filter({ hasText: say("feed.held", { site: SITE }) });
    await shown(card, { timeout: STEP_MS });
    runSql(app.userData, REFUSES);
    await card.getByRole("button", { name: say("feed.sendIt") }).click();
    await untilThere(join(app.userData, "workspace", HELD_JOURNAL));
    // The files as they lie on the disk now, which the app gets no chance to tidy. A retry can
    // rename the journal's next version away as this copies, so that file is left out.
    const logs = join(app.userData, "logs");
    const next = join(app.userData, "workspace", `${HELD_JOURNAL}.new`);
    const passing = [logs, next];
    cpSync(app.userData, left, {
      recursive: true,
      filter: (file) => !file.includes("Singleton") && !passing.includes(file),
    });
    runSql(app.userData, "DROP TRIGGER refuses_ends");
    // The app logs the refusal this test made, which its close would take for a flaw.
    await untilThere(join(logs, "errors.log"));
    const log = join(freshFolder(`crash-log-${language}`), "errors.log");
    renameSync(join(logs, "errors.log"), log);
    assert.match(readFileSync(log, "utf8"), /made-up refusal/);
    return { left, id: shownId(app.page) };
  } finally {
    await app.close();
  }
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a crash keeps the answer to a sent form that the database refused`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const before = sent();
      const { left, id } = await crashed(language);
      runSql(left, "DROP TRIGGER refuses_ends");
      const again = await startApp(left, { language, appearance: "light" });
      try {
        await again.page.evaluate((application) => {
          location.hash = `#workspace/${application}`;
        }, id);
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
}

void test("the app stayed in the background", neverInFront);

// A run a newer build ended, for a reason this build has no words for: the application still
// opens, its feed says a newer version ended the run and keeps what the agent said, and Try again runs
// the turn. The saved end stays as the newer build left it. A run holding events a newer build
// saved opens too: of a kind this build doesn't know, of one it knows with a new value, and of one
// it knows with a new field. Its feed says it can't show them, and they stay as saved while the
// person goes on (Next 339).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts later-end
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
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
import { attachmentShot } from "./fit-steps.ts";
import { untilEnded } from "./fill-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/later-end");
mkdirSync(shots, { recursive: true });
// Made-up data only (AGENTS.md, rule 8).
const SAID = "Codex stopped for a reason this version has no words for.";
// An event a newer build saved, of a kind this build doesn't know, with a field of its own.
const LATER_EVENT = {
  kind: "laterKind",
  at: "2026-12-20T09:30:00.000Z",
  note: "A newer build's own note.",
};
// A step a newer build saved, of a kind this build knows, with a value it doesn't.
const LATER_STEP = { kind: "step", step: "laterStep", at: "2026-12-20T09:30:01.000Z" };
// A field a newer build added to an event of a kind this build knows.
const LATER_FIELD = { took: { seconds: 3 } };

/** The application's runs, oldest first, as the database holds them. */
function savedRuns(db: DatabaseSync, application: string) {
  return db
    .prepare(
      "SELECT id, events_json AS events FROM agent_runs WHERE application_id = ? ORDER BY id",
    )
    .all(Number(application));
}

/** How the application's first run ended, as the database holds it. */
function firstEnd(db: DatabaseSync, application: string): unknown {
  const events: unknown = JSON.parse(String(savedRuns(db, application)[0]?.["events"]));
  assert.ok(Array.isArray(events));
  const ends: unknown[] = events.filter(
    (event: unknown) =>
      typeof event === "object" && event !== null && "kind" in event && event.kind === "ended",
  );
  assert.equal(ends.length, 1);
  return ends[0];
}

/** Gives every end the application's runs saved a reason this build doesn't know, and the first. */
function endLater(userData: string, application: string): unknown {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
  try {
    for (const row of savedRuns(db, application)) {
      const events: unknown = JSON.parse(String(row["events"]));
      assert.ok(Array.isArray(events));
      const later = events.map((event: unknown) =>
        typeof event === "object" && event !== null && "kind" in event && event.kind === "ended"
          ? { ...event, reason: "laterReason", said: SAID }
          : event,
      );
      const kept = JSON.stringify(later);
      db.prepare("UPDATE agent_runs SET events_json = ? WHERE id = ?").run(kept, Number(row["id"]));
    }
    return firstEnd(db, application);
  } finally {
    db.close();
  }
}

/**
 * Adds to the application's first run an event of a kind this build doesn't know and a step with a
 * value it doesn't, and gives the run's first event a field it doesn't know.
 */
function addLater(userData: string, application: string): void {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
  try {
    const [first] = savedRuns(db, application);
    assert.ok(first);
    const events: unknown = JSON.parse(String(first["events"]));
    assert.ok(Array.isArray(events));
    const [known, ...rest] = events;
    assert.ok(typeof known === "object" && known !== null);
    const kept = JSON.stringify([{ ...known, ...LATER_FIELD }, ...rest, LATER_EVENT, LATER_STEP]);
    db.prepare("UPDATE agent_runs SET events_json = ? WHERE id = ?").run(kept, Number(first["id"]));
  } finally {
    db.close();
  }
}

void test(
  `a run a newer build ended still opens, says so and runs again in ar`,
  LIMIT,
  async () => {
    const data = freshFolder(`later-end-ar`);
    const form = forms.pageUrl("greenhouse");
    writeFileSync(
      fakeHarnessFile(data),
      JSON.stringify({ turns: [{ calls: firstTurnCalls(form) }] }),
    );
    const say = messagesOf("ar");
    // A Codex folder that is gone ends the run before any turn, so one end is saved.
    const gone = join(freshFolder(`later-end-home-ar`), "gone");
    const first = await startApp(
      data,
      { language: "ar", appearance: "dark" },
      { CODEX_HOME: gone },
    );
    let application = "";
    try {
      await send(first.page, say, forms.pageUrl("employer"));
      await shown(first.page.getByText(say("run.ended.folderUnusable")), { timeout: STEP_MS });
      application = shownId(first.page);
    } finally {
      await first.close();
    }
    const end = endLater(data, application);
    const again = await startApp(data, { language: "ar", appearance: "dark" });
    const { page } = again;
    try {
      await setPageSize(page, { width: 1280, height: 768 });
      await page.evaluate((id) => {
        location.hash = `#workspace/${id}`;
      }, application);
      await shown(page.getByText(say("run.ended.laterBuild")), { timeout: STEP_MS });
      // A newer build may have ended a run of any agent, so its words are not put to Codex.
      await shown(page.getByText(say("run.ended.agentSaid")));
      await shown(page.getByText(SAID));
      await attachmentShot(page, join(shots, `ar.png`));
      await page.getByRole("button", { name: say("run.tryAgain") }).click();
      await siteCard(page, say, form);
    } finally {
      await again.close();
    }
    // The newer build's end is still as it saved it, for when the person goes back to that build.
    const db = new DatabaseSync(join(data, "workspace", DATABASE_FILE));
    try {
      assert.deepEqual(firstEnd(db, application), end);
    } finally {
      db.close();
    }
  },
);

void test(
  `a run holding events a newer build saved still opens, says so and goes on in ar`,
  LIMIT,
  async () => {
    const data = freshFolder(`later-event-ar`);
    const form = forms.pageUrl("greenhouse");
    const turns = [{ calls: firstTurnCalls(form) }];
    writeFileSync(fakeHarnessFile(data), JSON.stringify({ turns }));
    const say = messagesOf("ar");
    const first = await startApp(data, { language: "ar", appearance: "dark" });
    let application = "";
    try {
      await send(first.page, say, forms.pageUrl("employer"));
      await siteCard(first.page, say, form);
      await untilEnded(first.page, "ended");
      application = shownId(first.page);
    } finally {
      await first.close();
    }
    addLater(data, application);
    const again = await startApp(data, { language: "ar", appearance: "dark" });
    const { page } = again;
    try {
      await setPageSize(page, { width: 1280, height: 768 });
      await page.evaluate((id) => {
        location.hash = `#workspace/${id}`;
      }, application);
      const card = await siteCard(page, say, form);
      await shown(page.getByText(say("feed.hiddenEvents"), { exact: true }));
      await attachmentShot(page, join(shots, `hidden-ar.png`));
      await card.getByRole("button", { name: say("site.confirm") }).click();
      await shown(page.getByText(say("site.confirmed"), { exact: true }), { timeout: STEP_MS });
      // The person has no CV, so the run goes on to its next step, which ends it and says so.
      await shown(page.getByText(say("run.ended.noCv")), { timeout: STEP_MS });
    } finally {
      await again.close();
    }
    // The person's answer went on the run that holds the newer build's events, which stay as saved.
    const db = new DatabaseSync(join(data, "workspace", DATABASE_FILE));
    try {
      const [asked] = savedRuns(db, application);
      const events: unknown = JSON.parse(String(asked?.["events"]));
      assert.ok(Array.isArray(events));
      const later = (word: string) =>
        events.filter((event: unknown) => JSON.stringify(event).includes(word));
      assert.deepEqual(later("laterKind"), [LATER_EVENT]);
      assert.deepEqual(later("laterStep"), [LATER_STEP]);
      assert.deepEqual(events[0]?.took, LATER_FIELD.took);
      assert.match(String(asked?.["events"]), /"kind":"siteAnswer"/);
    } finally {
      db.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

// An application that moved to Applied by itself goes on like any other in the real app: it can be
// snoozed and settled, comes through a restart, moves back to work and is deleted (T3_FEATURES §2;
// PRD, Journey B step 9). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test } from "node:test";
import { addActiveTime } from "@applycalm/core/active-time";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  assertNoErrorsLogged,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  type RunningApp,
  watchFront,
} from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { handoff, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { endings } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

const PAGE = forms.pageUrl("person-sends");
const SITE = new URL(PAGE).host;
const FORM = `${PAGE}#script=/sent/json`;
const DONE = "The form is filled. Read it, then press Submit application yourself.";
const FILL = { calls: [read, type("Full name", "Rana Example"), handoff("ready_to_submit", DONE)] };
const ACTIVE_MS = 60_000;

/** The one application of the list, with how it rests, or none once it is deleted. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const [job] = await window.applycalm.listApplications();
    const [thread] = await window.applycalm.listThreadStates();
    const rests = { settled: thread?.settledAt != null, snoozedUntil: thread?.snoozedUntil };
    return job && { id: job.id, status: job.status, ...rests };
  });

const line = (page: Page) => page.locator('[data-part="sent-form"]');

/** Sends the form as the person, then snoozes and settles the application it moved to Applied. */
async function sendsAndRests(app: RunningApp, say: Say) {
  const { page } = app;
  await toFill(page, say, FORM, "handoff");
  await tabPage(app, FORM).getByRole("button", { name: "Submit application" }).click();
  await shown(line(page).getByText(say("feed.applied", { site: SITE })), { timeout: STEP_MS });
  const id = (await stored(page))?.id ?? assert.fail("The application is gone");
  const snoozedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await page.evaluate(
    async ([application, day]) => {
      await window.applycalm.setSnoozed({ application, until: day });
      await window.applycalm.setSettled({ application, settled: true });
    },
    [id, snoozedUntil] as const,
  );
  return { id, snoozedUntil };
}

async function movesBackAndGoes(
  page: Page,
  say: Say,
  { id, snoozedUntil }: { readonly id: string; readonly snoozedUntil: string },
) {
  await page.evaluate((application) => {
    location.hash = `#workspace/${application}`;
  }, id);
  await shown(line(page), { timeout: STEP_MS });
  assert.deepEqual(await stored(page), { id, status: "applied", settled: true, snoozedUntil });
  const ends = await endings(page);
  assert.ok(ends.every((end) => !end.startsWith("failed")));
  const back = say("feed.moveBack", { status: say("status.ready") });
  await line(page).getByRole("button", { name: back }).click();
  await shown(line(page).getByRole("button"), { state: "detached", timeout: STEP_MS });
  // A ready form waits on the person, which ends the snooze as well.
  const woken = await until("the end of the snooze", async () => {
    const now = await stored(page);
    return now?.snoozedUntil === null ? now : undefined;
  });
  assert.deepEqual(woken, { id, status: "ready", settled: false, snoozedUntil: null });
  assert.deepEqual(await endings(page), ends, "no turn starts by itself");
  const { activeMs } = await page.evaluate((of) => window.applycalm.getRecord(of), id);
  assert.ok(activeMs >= ACTIVE_MS);
  await page.evaluate((application) => window.applycalm.deleteApplication(application), id);
  assert.equal(await stored(page), undefined);
}

void test(
  "an application that moved to Applied by itself rests, restarts, moves back and is deleted",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const first = await appWith("applied-rests", "en", turnsIn("en", FORM, [FILL]));
    const { userData } = first;
    let rests: Awaited<ReturnType<typeof sendsAndRests>>;
    try {
      rests = await sendsAndRests(first, say);
    } finally {
      await first.close();
    }
    // The active time a person's keys and presses would have added, which no test's reach.
    const counted = addActiveTime(Number(rests.id), ACTIVE_MS);
    await Effect.runPromise(Effect.provide(counted, storageLayer(join(userData, "workspace"))));
    const second = await startApp(userData, { language: "en", appearance: "light" });
    try {
      await movesBackAndGoes(second.page, say, rests);
    } finally {
      await second.close();
    }
    assertNoErrorsLogged(userData);
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

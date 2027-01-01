// Settling an application by hand and after days without activity, and what wakes one at rest
// (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import {
  ApplicationNotFound,
  addApplication,
  type ApplicationStatus,
} from "../src/applications.ts";
import { keepMessage } from "../src/messages.ts";
import { goesOn } from "../src/resume.ts";
import { endWorkingRuns } from "../src/resume.ts";
import { askSite, endRun, proposeRoute, startRun } from "../src/runs.ts";
import { setSettled, settleInactive, wake } from "../src/settle.ts";
import { listThreadStates, setPinned, setSnoozed } from "../src/threads.ts";
import { joinLine, waitsInLine } from "../src/waiting-line.ts";
import { atTime, iso, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7;
const HOST = "apply.orchard-lane.example";

const job = (status: ApplicationStatus = "in_progress") =>
  addApplication({
    company: "Orchard Lane",
    roleTitle: "Garden Planner",
    location: null,
    sourceUrl: "https://orchard-lane.example/jobs/1",
    status,
  });

const stateOf = (id: number) =>
  Effect.map(listThreadStates, (states) => states.find((state) => state.applicationId === id));

/** An application whose only run the person stopped, which waits on nothing. */
const stopped = Effect.gen(function* () {
  const id = yield* job();
  yield* endRun(yield* startRun(id, "codex"), "failed", { kind: "ended", reason: "byPerson" });
  return id;
});

void test("an application settles by hand, keeps its pin and comes back as it was", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, job());
    await atTime(folder, NOW, setPinned(id, true));
    await atTime(folder, NOW, setSettled(id, true));
    const settled = await atTime(folder, NOW, stateOf(id));
    assert.deepEqual(settled, {
      applicationId: id,
      pinned: true,
      snoozedUntil: null,
      settledAt: iso(NOW),
      searchId: null,
      name: null,
    });
    await atTime(folder, NOW, setSettled(id, false));
    const back = await atTime(folder, NOW, stateOf(id));
    assert.deepEqual(back, { ...settled, settledAt: null });
    const missing = await atTime(folder, NOW, Effect.flip(setSettled(9999, true)));
    assert.ok(missing instanceof ApplicationNotFound);
    assert.equal(missing.id, 9999);
  }));

void test("a new turn brings a settled application back, and a message ends a snooze too", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, job());
    await atTime(folder, NOW, setSettled(id, true));
    await atTime(folder, NOW, setSnoozed(id, iso(NOW + DAY)));
    await atTime(folder, NOW, startRun(id, "codex"));
    const turned = await atTime(folder, NOW, stateOf(id));
    assert.equal(turned?.settledAt, null);
    // The agent's next step is no word of the person's, so the snooze lasts.
    assert.equal(turned?.snoozedUntil, iso(NOW + DAY));
    await atTime(folder, NOW, keepMessage(id, "Go on with this one"));
    assert.equal((await atTime(folder, NOW, stateOf(id)))?.snoozedUntil, null);
  }));

void test("waking ends the rest of an application, and says whether it rested", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, job());
    assert.equal(await atTime(folder, NOW, wake(id)), false);
    await atTime(folder, NOW, setSnoozed(id, iso(NOW + DAY)));
    assert.equal(await atTime(folder, NOW, wake(id)), true);
    assert.equal(await atTime(folder, NOW, wake(id)), false);
    await atTime(folder, NOW, setSettled(id, true));
    assert.equal(await atTime(folder, NOW, wake(id)), true);
    const state = await atTime(folder, NOW, stateOf(id));
    assert.equal(state?.settledAt, null);
    // A snooze that ran out is no rest to wake from.
    await atTime(folder, NOW, setSnoozed(id, iso(NOW + DAY)));
    assert.equal(await atTime(folder, NOW + 2 * DAY, wake(id)), false);
  }));

void test("days without activity settle an application that waits on nobody", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, stopped);
    assert.deepEqual(await atTime(folder, NOW + WEEK * DAY - 1, settleInactive(WEEK)), []);
    assert.deepEqual(await atTime(folder, NOW + WEEK * DAY, settleInactive(WEEK)), [id]);
    assert.deepEqual(await atTime(folder, NOW + WEEK * DAY, settleInactive(WEEK)), []);
    // Brought back by the person, it has the whole time again.
    await atTime(folder, NOW + WEEK * DAY, setSettled(id, false));
    assert.deepEqual(await atTime(folder, NOW + (2 * WEEK - 1) * DAY, settleInactive(WEEK)), []);
    assert.deepEqual(await atTime(folder, NOW + 2 * WEEK * DAY, settleInactive(WEEK)), [id]);
  }));

void test("one pinned, asleep, at work, waiting on the person or out of work is left alone", () =>
  inFolder(async (folder) => {
    const later = NOW + 30 * DAY;
    const pinned = await atTime(folder, NOW, stopped);
    await atTime(folder, NOW, setPinned(pinned, true));
    const asleep = await atTime(folder, NOW, stopped);
    await atTime(folder, NOW, setSnoozed(asleep, iso(later + DAY)));
    const woken = await atTime(folder, NOW, stopped);
    await atTime(folder, NOW, setSnoozed(woken, iso(later - DAY)));
    await atTime(folder, NOW, job("applied"));
    await atTime(
      folder,
      NOW,
      Effect.flatMap(job(), (id) => startRun(id, "codex")),
    );
    const asks = Effect.gen(function* () {
      const asked = yield* startRun(yield* job(), "codex");
      const url = `https://${HOST}/jobs/1`;
      yield* proposeRoute(asked, { kind: "employer_site", url, evidence: "Its careers page." });
      yield* askSite(asked, HOST);
      yield* endRun(asked, "ended");
    });
    await atTime(folder, NOW, asks);
    assert.deepEqual(await atTime(folder, later, settleInactive(WEEK)), []);
    assert.deepEqual(await atTime(folder, later + WEEK * DAY, settleInactive(WEEK)), [woken]);
  }));

void test("one whose Try again waits for its turn is left alone, whatever its last run says", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, stopped);
    await atTime(folder, NOW + WEEK * DAY - 1, joinLine(id, { front: false }));
    assert.deepEqual(await atTime(folder, NOW + WEEK * DAY, settleInactive(WEEK)), []);
    assert.equal(await atTime(folder, NOW + WEEK * DAY, waitsInLine(id)), true);
  }));

void test("a settled application does not go on by itself after a restart", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, job());
    await atTime(folder, NOW, startRun(id, "codex"));
    await atTime(folder, NOW, setSettled(id, true));
    await atTime(folder, NOW, endWorkingRuns);
    assert.deepEqual(await atTime(folder, NOW, goesOn), []);
    await atTime(folder, NOW, setSettled(id, false));
    assert.equal((await atTime(folder, NOW, goesOn)).length, 1);
  }));

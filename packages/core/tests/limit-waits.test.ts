// The applications that go on by themselves once a usage limit resets (T3_FEATURES §2). Made-up data.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { addApplication, statusOf } from "../src/applications.ts";
import { deleteApplication } from "../src/delete.ts";
import { endWait, limitEnd, limitWaitOf, limitWaits, waitForReset } from "../src/limit-waits.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { waitForContinue } from "../src/resume.ts";
import type { RunEndNote } from "../src/run-events.ts";
import { endRun, runsOf, startRun } from "../src/runs.ts";
import { setSettled, settleInactive } from "../src/settle.ts";
import { listThreadStates, setSnoozed } from "../src/threads.ts";
import { moveApplication } from "../src/tracking.ts";
import { joinLine } from "../src/waiting-line.ts";
import { atTime, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const RESET = NOW + 3 * HOUR;
const reached = (resetsAt?: string): RunEndNote => ({
  kind: "ended",
  reason: "usageLimit",
  said: "You've hit your session limit",
  ...(resetsAt === undefined ? {} : { resetsAt }),
});

/** An application whose only run ended as `note` says, and which then needs the person. */
const endedWith = (note: RunEndNote, company = "Kestrel") =>
  Effect.gen(function* () {
    const id = yield* addApplication({
      company,
      roleTitle: "Map designer",
      location: null,
      sourceUrl: `https://${company.toLowerCase()}.example/jobs/1`,
      status: "needs_you",
    });
    yield* endRun(yield* startRun(id, "codex"), "failed", note);
    return id;
  });
const atLimit = endedWith(reached(iso(RESET)));

/** An application that waits for its reset by the person's yes. */
const waiting = (folder: string) =>
  atTime(
    folder,
    NOW,
    Effect.gen(function* () {
      const id = yield* atLimit;
      assert.equal(yield* waitForReset(id), true);
      return id;
    }),
  );

const waits = (folder: string, at: number) =>
  atTime(
    folder,
    at,
    Effect.map(limitWaits, (all) => all.map(({ application, dueAt }) => ({ application, dueAt }))),
  );

void test("a run keeps that it ended at the limit, and when the limit resets", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, atLimit);
    const runs = await atTime(folder, NOW, runsOf(id));
    assert.deepEqual(limitEnd(runs), { ...reached(iso(RESET)), at: iso(NOW) });
    const stopped = await atTime(folder, NOW, endedWith({ kind: "ended", reason: "byPerson" }));
    assert.equal(limitEnd(await atTime(folder, NOW, runsOf(stopped))), undefined);
  }));

void test("the person's yes keeps the wait across a restart, and calling it off ends it", () =>
  inFolder(async (folder) => {
    const id = await waiting(folder);
    // Each `atTime` opens the workspace again, as a start of the app does.
    const wait = [{ application: id, dueAt: iso(RESET) }];
    assert.deepEqual(await waits(folder, NOW + HOUR), wait);
    assert.equal(await atTime(folder, NOW, statusOf(id)), "in_progress");
    // The wait stands once its time has passed, so the app can say so.
    assert.deepEqual(await waits(folder, RESET + DAY), wait);
    await atTime(folder, NOW + HOUR, endWait(id));
    assert.deepEqual(await waits(folder, NOW + HOUR), []);
    assert.equal(await atTime(folder, NOW, statusOf(id)), "needs_you");
  }));

void test("nothing waits without a reset time, after it, or after another end", () =>
  inFolder(async (folder) => {
    const unknown = await atTime(folder, NOW, endedWith(reached()));
    const late = await atTime(folder, NOW, atLimit);
    const other = await atTime(folder, NOW, endedWith({ kind: "ended", reason: "stopped" }));
    assert.equal(await atTime(folder, NOW, waitForReset(unknown)), false);
    assert.equal(await atTime(folder, RESET, waitForReset(late)), false);
    assert.equal(await atTime(folder, NOW, waitForReset(other)), false);
    assert.deepEqual(await waits(folder, NOW), []);
    assert.equal(await atTime(folder, NOW, statusOf(late)), "needs_you");
  }));

void test("a run that begins, the line, a settle, a move, a closed posting and a delete end the wait", () =>
  inFolder(async (folder) => {
    const ends: ((id: number) => Effect.Effect<unknown, unknown, SqlClient.SqlClient>)[] = [
      (id: number) => startRun(id, "codex"),
      (id: number) => joinLine(id, {}),
      (id: number) => setSettled(id, true),
      (id: number) => moveApplication(id, "archived"),
      (id: number) => keepPostingAnswer(id, "closed"),
      (id: number) => deleteApplication(folder, id, join(folder, "aside")),
    ];
    for (const end of ends) {
      const id = await waiting(folder);
      await atTime(folder, NOW + MINUTE, end(id));
      assert.deepEqual(await waits(folder, NOW + MINUTE), [], String(end));
    }
  }));

void test("a wait lasts as long as a snooze that ends after the reset", () =>
  inFolder(async (folder) => {
    const id = await waiting(folder);
    await atTime(folder, NOW, setSnoozed(id, iso(RESET + HOUR)));
    const later = [{ application: id, dueAt: iso(RESET + HOUR) }];
    assert.deepEqual(await waits(folder, NOW), later);
    await atTime(folder, NOW, setSnoozed(id, iso(NOW + MINUTE)));
    const atReset = [{ application: id, dueAt: iso(RESET) }];
    assert.deepEqual(await waits(folder, NOW), atReset);
  }));

void test("the person's yes brings a settled application back, which days of waiting settle no more", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, endedWith(reached(iso(NOW + 6 * DAY))));
    await atTime(folder, NOW, setSettled(id, true));
    assert.equal(await atTime(folder, NOW, waitForReset(id)), true);
    const [state] = await atTime(folder, NOW, listThreadStates);
    assert.equal(state?.settledAt, null);
    assert.deepEqual(await atTime(folder, NOW + 5 * DAY, settleInactive(3)), []);
    await atTime(folder, NOW + 5 * DAY, endWait(id));
    assert.deepEqual(await atTime(folder, NOW + 10 * DAY, settleInactive(3)), [id]);
  }));

void test("a restored backup goes on with nothing by itself", () =>
  inFolder(async (folder) => {
    const id = await waiting(folder);
    await atTime(folder, NOW, waitForContinue);
    assert.deepEqual(await waits(folder, NOW), []);
    assert.equal(await atTime(folder, NOW, statusOf(id)), "needs_you");
  }));

void test("a wait names the run it follows, so a later wait is another one", () =>
  inFolder(async (folder) => {
    const id = await waiting(folder);
    const first = (await atTime(folder, NOW, runsOf(id))).at(-1)?.id;
    assert.equal((await atTime(folder, NOW, limitWaitOf(id)))?.afterRun, first);
    const again = Effect.gen(function* () {
      const run = yield* startRun(id, "codex");
      yield* endRun(run, "failed", reached(iso(RESET + HOUR)));
      yield* waitForReset(id);
      return [run, (yield* limitWaitOf(id))?.afterRun];
    });
    const [second, after] = await atTime(folder, NOW, again);
    assert.equal(after, second);
    assert.notEqual(second, first);
  }));

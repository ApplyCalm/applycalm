// The applications that go on by themselves once a usage limit resets (T3_FEATURES §2). Made-up data.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { addApplication, statusOf } from "../src/applications.ts";
import { deleteApplication } from "../src/delete.ts";
import {
  limitEnd,
  limitLapsed,
  limitWaitOf,
  limitWaits,
  waitForReset,
} from "../src/limit-waits.ts";
import { endYes, lapseYes, limitYesOf, startAtReset } from "../src/limit-yes.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { waitForContinue } from "../src/resume.ts";
import type { RunEndNote } from "../src/run-events.ts";
import { endRun, runsOf, startRun } from "../src/runs.ts";
import { setSettled, settleInactive } from "../src/settle.ts";
import { listThreadStates, setSnoozed } from "../src/threads.ts";
import { moveApplication } from "../src/tracking.ts";
import { joinLine, waitingLine } from "../src/waiting-line.ts";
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

/** The person's yes on the page of `id`, which shows its last run. */
const sayYes = (id: number) =>
  Effect.gen(function* () {
    return yield* waitForReset(id, (yield* runsOf(id)).at(-1)?.id ?? 0);
  });

/** An application that waits for its reset by the person's yes. */
const waiting = (folder: string) =>
  atTime(
    folder,
    NOW,
    Effect.gen(function* () {
      const id = yield* atLimit;
      assert.equal(yield* sayYes(id), true);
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
    await atTime(folder, NOW + HOUR, endYes(id));
    assert.deepEqual(await waits(folder, NOW + HOUR), []);
    assert.equal(await atTime(folder, NOW, statusOf(id)), "needs_you");
  }));

void test("nothing waits without a reset time, after it, or after another end", () =>
  inFolder(async (folder) => {
    const unknown = await atTime(folder, NOW, endedWith(reached()));
    const late = await atTime(folder, NOW, atLimit);
    const other = await atTime(folder, NOW, endedWith({ kind: "ended", reason: "stopped" }));
    assert.equal(await atTime(folder, NOW, sayYes(unknown)), false);
    assert.equal(await atTime(folder, RESET, sayYes(late)), false);
    assert.equal(await atTime(folder, NOW, sayYes(other)), false);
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
    assert.equal(await atTime(folder, NOW, sayYes(id)), true);
    const [state] = await atTime(folder, NOW, listThreadStates);
    assert.equal(state?.settledAt, null);
    assert.deepEqual(await atTime(folder, NOW + 5 * DAY, settleInactive(3)), []);
    await atTime(folder, NOW + 5 * DAY, endYes(id));
    assert.deepEqual(await atTime(folder, NOW + 10 * DAY, settleInactive(3)), [id]);
  }));

void test("a restored backup goes on with nothing by itself", () =>
  inFolder(async (folder) => {
    const id = await waiting(folder);
    const queued = await waiting(folder);
    await joined(folder, queued);
    const ordinary = await atTime(folder, NOW, atLimit);
    await atTime(folder, RESET, joinLine(ordinary, { front: true }));
    await atTime(folder, RESET, waitForContinue);
    assert.equal(await atTime(folder, RESET, limitYesOf(queued)), undefined);
    assert.equal(await atTime(folder, RESET, statusOf(queued)), "needs_you");
    assert.deepEqual(await atTime(folder, RESET, waitingLine), [
      { application: ordinary, handedBack: false },
    ]);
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
      yield* sayYes(id);
      return [run, (yield* limitWaitOf(id))?.afterRun];
    });
    const [second, after] = await atTime(folder, NOW, again);
    assert.equal(after, second);
    assert.notEqual(second, first);
  }));

/** The run `id` waits for, once its reset came and it joined the line in place of its wait. */
const joined = async (folder: string, id: number) => {
  const wait = await atTime(folder, RESET, limitWaitOf(id));
  assert(wait);
  await atTime(folder, RESET, joinLine(id, { limit: wait.afterRun }));
  return wait.afterRun;
};
const runCount = (folder: string, id: number) =>
  atTime(
    folder,
    NOW,
    Effect.map(runsOf(id), (runs) => runs.length),
  );

void test("a page that shows an older run gives no yes to the limit of a later one", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, atLimit);
    const shown = (await atTime(folder, NOW, runsOf(id))).at(-1)?.id ?? 0;
    const later = Effect.gen(function* () {
      yield* endRun(yield* startRun(id, "codex"), "failed", reached(iso(RESET + DAY)));
    });
    await atTime(folder, NOW, later);
    assert.equal(await atTime(folder, NOW, waitForReset(id, shown)), false);
    assert.deepEqual(await waits(folder, NOW), []);
  }));

void test("a yes that joins the line keeps the run it is for, also across a restart", () =>
  inFolder(async (folder) => {
    const id = await waiting(folder);
    const afterRun = await joined(folder, id);
    assert.deepEqual(await waits(folder, RESET), []);
    assert.deepEqual(await atTime(folder, RESET + HOUR, waitingLine), [
      { application: id, handedBack: false, limit: afterRun },
    ]);
    assert.deepEqual(await atTime(folder, RESET, limitYesOf(id)), { application: id, afterRun });
  }));

void test("a yes the person called off joins no line, and their own ask takes its place there", () =>
  inFolder(async (folder) => {
    const off = await waiting(folder);
    const [wait] = await atTime(folder, NOW, limitWaits);
    assert.ok(wait);
    assert.equal(wait.application, off);
    await atTime(folder, RESET, endYes(off));
    await atTime(folder, RESET, joinLine(off, { limit: wait.afterRun }));
    assert.deepEqual(await atTime(folder, RESET, waitingLine), []);
    assert.equal(await atTime(folder, RESET, statusOf(off)), "needs_you");
    const id = await waiting(folder);
    await joined(folder, id);
    await atTime(folder, RESET, joinLine(id, { front: true }));
    const own = [{ application: id, handedBack: false }];
    assert.deepEqual(await atTime(folder, RESET, waitingLine), own);
    assert.equal(await atTime(folder, RESET, limitYesOf(id)), undefined);
  }));

void test("either the call-off or the start wins, from the wait and from the line", () =>
  inFolder(async (folder) => {
    for (const inLine of [false, true]) {
      const [off, on] = [await waiting(folder), await waiting(folder)];
      const runs = new Map<number, number>();
      for (const id of [off, on]) {
        const wait = await atTime(folder, NOW, limitWaitOf(id));
        runs.set(id, wait?.afterRun ?? 0);
        if (inLine) await joined(folder, id);
      }
      const start = (id: number, at = RESET) =>
        atTime(folder, at, startAtReset(id, runs.get(id) ?? 0, "codex"));
      await atTime(folder, RESET, endYes(off));
      assert.equal(await start(off), undefined);
      assert.equal(await runCount(folder, off), 1);
      assert.equal(typeof (await start(on)), "number");
      // The run is at work by now, so the late press changes nothing.
      await atTime(folder, RESET, endYes(on));
      assert.equal(await atTime(folder, RESET, statusOf(on)), "in_progress");
      assert.equal(await start(on), undefined);
      assert.equal(await runCount(folder, on), 2);
    }
  }));

void test("no run starts before the reset, nor while a snooze lasts", () =>
  inFolder(async (folder) => {
    const id = await waiting(folder);
    const { afterRun } = (await atTime(folder, NOW, limitWaitOf(id))) ?? { afterRun: 0 };
    assert.equal(
      await atTime(folder, RESET - MINUTE, startAtReset(id, afterRun, "codex")),
      undefined,
    );
    await atTime(folder, NOW, setSnoozed(id, iso(RESET + HOUR)));
    assert.equal(await atTime(folder, RESET, startAtReset(id, afterRun, "codex")), undefined);
    assert.equal((await waits(folder, RESET)).length, 1);
  }));

void test("a yes that ends by itself says so until something is asked of the application", () =>
  inFolder(async (folder) => {
    const lapsed = async (inLine: boolean) => {
      const id = await waiting(folder);
      const { afterRun } = (await atTime(folder, NOW, limitWaitOf(id))) ?? { afterRun: 0 };
      if (inLine) await joined(folder, id);
      assert.equal(await atTime(folder, RESET, lapseYes(id, afterRun + 1)), false);
      assert.equal(await atTime(folder, RESET, lapseYes(id, afterRun)), true);
      assert.equal(await atTime(folder, RESET, limitLapsed(id)), true);
      assert.equal(await atTime(folder, RESET, limitYesOf(id)), undefined);
      assert.equal(await atTime(folder, RESET, statusOf(id)), "needs_you");
      assert.equal(await atTime(folder, RESET, startAtReset(id, afterRun, "codex")), undefined);
      return id;
    };
    const ends: ((id: number) => Effect.Effect<unknown, unknown, SqlClient.SqlClient>)[] = [
      (id) => startRun(id, "codex"),
      (id) => joinLine(id, {}),
      (id) => setSettled(id, true),
      sayYes,
    ];
    for (const [place, end] of ends.entries()) {
      const id = await lapsed(place % 2 === 0);
      await atTime(folder, NOW, end(id));
      assert.equal(await atTime(folder, NOW, limitLapsed(id)), false, String(end));
    }
    // The person's own call-off says nothing, and days without activity settle one that lapsed.
    const off = await waiting(folder);
    await atTime(folder, NOW, endYes(off));
    assert.equal(await atTime(folder, NOW, limitLapsed(off)), false);
    const quiet = await lapsed(false);
    assert((await atTime(folder, RESET + 9 * DAY, settleInactive(3))).includes(quiet));
  }));

void test("a waiting application that was settled needs the person once it is back", () =>
  inFolder(async (folder) => {
    const id = await waiting(folder);
    await atTime(folder, NOW, setSettled(id, true));
    await atTime(folder, NOW, setSettled(id, false));
    assert.deepEqual(await waits(folder, NOW), []);
    assert.equal(await atTime(folder, NOW, statusOf(id)), "needs_you");
  }));

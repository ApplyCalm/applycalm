// When the check that nobody waits for asks about a posting, and when it does not (ARCHITECTURE
// §6.3 and §6.5): what holds it back, how often it comes, and what a site's silence means.
import assert from "node:assert/strict";
import { test } from "node:test";
import { moveApplication } from "@applycalm/core/tracking";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import {
  answers,
  FREE,
  HOUR,
  meanwhile,
  NO_ANSWER,
  NOW,
  timesAsked,
  watched,
} from "./posting-site.ts";

void test("a check that waits asks nothing, opening the application still asks, and the next check catches up", async () => {
  const clock = { now: NOW };
  let free = false;
  const background = { ...FREE, mayRun: async () => free, checkDays: () => 1 };
  const { watch, settled, job } = watched(clock, [], background);
  const opened = await job("/waits/opened");
  const closing = await job("/waits/closing");
  answers.set("/waits/closing", 410);
  await watch.sweep();
  assert.deepEqual([timesAsked("/waits/opened"), timesAsked("/waits/closing")], [0, 0]);
  await watch.opened(opened);
  assert.deepEqual([timesAsked("/waits/opened"), timesAsked("/waits/closing")], [1, 0]);
  assert.deepEqual(settled, []);
  free = true;
  await watch.sweep();
  assert.deepEqual([timesAsked("/waits/opened"), timesAsked("/waits/closing")], [1, 1]);
  assert.deepEqual(settled, [closing]);
});

void test("a check that has to wait halfway asks about no further posting", async () => {
  let looks = 0;
  // The screen locks once the first posting was asked about.
  const background = { ...FREE, mayRun: async () => (looks += 1) === 1, checkDays: () => 1 };
  const { watch, job } = watched({ now: NOW }, [], background);
  await job("/halfway/first");
  await job("/halfway/second");
  await watch.sweep();
  assert.deepEqual([timesAsked("/halfway/first"), timesAsked("/halfway/second")], [1, 0]);
});

void test("the check runs as often as the person chose, or only when they open the application", async () => {
  const clock = { now: NOW };
  let days = 3;
  const background = { ...FREE, mayRun: async () => true, checkDays: () => days };
  const { watch, job } = watched(clock, [], background);
  const application = await job("/often");
  await watch.sweep();
  clock.now = NOW + 71 * HOUR;
  await watch.sweep();
  assert.equal(timesAsked("/often"), 1);
  clock.now = NOW + 72 * HOUR;
  await watch.sweep();
  assert.equal(timesAsked("/often"), 2);
  days = 0;
  clock.now = NOW + 1000 * HOUR;
  await watch.sweep();
  assert.equal(timesAsked("/often"), 2);
  await watch.opened(application);
  assert.equal(timesAsked("/often"), 3);
});

void test("a check under way takes up a new choice of how often before its next posting", async () => {
  const clock = { now: NOW };
  let days = 1;
  let then = 1;
  const { watch, job } = watched(clock, [], { ...FREE, checkDays: () => days });
  // The choice changes once the first posting was asked about.
  meanwhile.set("/choice/first", async () => {
    days = then;
  });
  await job("/choice/first");
  await job("/choice/second");
  await watch.sweep();
  for (const next of [3, 0]) {
    clock.now += 24 * HOUR;
    [days, then] = [1, next];
    // oxlint-disable-next-line eslint/no-await-in-loop -- one day after another
    await watch.sweep();
  }
  assert.deepEqual([timesAsked("/choice/first"), timesAsked("/choice/second")], [3, 1]);
});

void test("the computer is asked last, once it is known that a posting is still due", async () => {
  let looks = 0;
  let open: (() => Promise<void>) | undefined;
  const background = {
    ...FREE,
    mayRun: async () => {
      looks += 1;
      await open?.();
      return true;
    },
    checkDays: () => 1,
  };
  const { watch, job } = watched({ now: NOW }, [], background);
  await job("/last/first");
  const second = await job("/last/second");
  // The person opens the second one meanwhile, which asks about it, so it is not due any more.
  open = () => watch.opened(second);
  await watch.sweep();
  assert.deepEqual([looks, timesAsked("/last/first"), timesAsked("/last/second")], [1, 1, 1]);
});

/** Deletes `application`, as the person can at any moment. */
const deleted = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM applications WHERE id = ${application}`;
  });

void test("what the person does while the computer is asked for its power counts before the request", async () => {
  const steps: (() => Promise<unknown>)[] = [];
  let days = 1;
  const background = {
    ...FREE,
    checkDays: () => days,
    mayRun: async () => {
      await steps.shift()?.();
      return true;
    },
  };
  const { workspace, watch, job } = watched({ now: NOW }, [], background);
  const paths = ["archived", "opened", "deleted", "kept", "never"].map((name) => `/probe/${name}`);
  const applications: number[] = [];
  // One after another, as the check goes through them in the order they were added.
  // oxlint-disable-next-line eslint/no-await-in-loop
  for (const path of paths) applications.push(await job(path));
  const [archived = 0, opened = 0, gone = 0] = applications;
  steps.push(
    () => workspace(moveApplication(archived, "archived")),
    () => watch.opened(opened),
    () => workspace(deleted(gone)),
    async () => undefined,
    // The person turns the check off.
    async () => {
      days = 0;
    },
  );
  await watch.sweep();
  assert.deepEqual(paths.map(timesAsked), [0, 1, 0, 1, 0]);
});

void test("an application deleted while its site is asked does not stop the check of the others", async () => {
  const { workspace, watch, settled, job } = watched({ now: NOW });
  const gone = await job("/deleted/gone");
  const closing = await job("/deleted/closing");
  meanwhile.set("/deleted/gone", () => workspace(deleted(gone)));
  answers.set("/deleted/gone", 410);
  answers.set("/deleted/closing", 410);
  await watch.sweep();
  assert.deepEqual(settled, [closing]);
});

void test("a request that failed as the network went away is no miss, so the next look asks at once", async () => {
  let online = false;
  const background = { ...FREE, online: () => online };
  const { watch, settled, job } = watched({ now: NOW }, [], background);
  const application = await job("/went-away");
  answers.set("/went-away", NO_ANSWER);
  await watch.sweep();
  online = true;
  answers.set("/went-away", 410);
  await watch.sweep();
  assert.deepEqual(settled, [application]);
});

void test("a request no site answered is no check, however many looks a wake brings, so the next hour asks again", async () => {
  const clock = { now: NOW };
  const { watch, settled, job } = watched(clock);
  const application = await job("/no-answer");
  answers.set("/no-answer", NO_ANSWER);
  // A wake, an unlock and a plug each look again, and the person opens it too.
  await Promise.all([watch.sweep(), watch.sweep(), watch.sweep(), watch.sweep()]);
  assert.equal(timesAsked("/no-answer"), 1);
  await watch.opened(application);
  assert.equal(timesAsked("/no-answer"), 2);
  answers.set("/no-answer", 410);
  clock.now += HOUR;
  await watch.sweep();
  assert.deepEqual(settled, [application]);
});

void test("after an opening that got no answer, the next look waits as well", async () => {
  const clock = { now: NOW };
  const { watch, job } = watched(clock);
  const application = await job("/opened-silent");
  answers.set("/opened-silent", NO_ANSWER);
  await watch.opened(application);
  await watch.sweep();
  assert.equal(timesAsked("/opened-silent"), 1);
  clock.now += HOUR;
  await watch.sweep();
  assert.equal(timesAsked("/opened-silent"), 2);
});

void test("a site that gives no answer three hours in a row counts as checked, and a site that answers does at once", async () => {
  const clock = { now: NOW };
  const { watch, job } = watched(clock);
  await job("/dead");
  await job("/failing");
  answers.set("/dead", NO_ANSWER);
  answers.set("/failing", 500);
  const later = async (hours: number) => {
    clock.now += hours * HOUR;
    await watch.sweep();
    return [timesAsked("/dead"), timesAsked("/failing")];
  };
  assert.deepEqual(await later(0), [1, 1]);
  assert.deepEqual(await later(1), [2, 1]);
  assert.deepEqual(await later(1), [3, 1]);
  assert.deepEqual(await later(1), [3, 1]);
  // A day after it counted, the count starts anew, and an answer ends it.
  assert.deepEqual(await later(23), [4, 2]);
  assert.deepEqual(await later(1), [5, 2]);
  answers.set("/dead", 200);
  assert.deepEqual(await later(1), [6, 2]);
  answers.set("/dead", NO_ANSWER);
  assert.deepEqual(await later(24), [7, 3]);
  assert.deepEqual(await later(1), [8, 3]);
});

void test("a check asked for while one runs starts after it, and finds what came since", async () => {
  let looks = 0;
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  const { promise: looking, resolve: looked } = Promise.withResolvers<void>();
  const background = {
    ...FREE,
    mayRun: async () => {
      looks += 1;
      looked();
      await held;
      return true;
    },
    checkDays: () => 1,
  };
  const { watch, job } = watched({ now: NOW }, [], background);
  await job("/one/first");
  await job("/one/second");
  const opened = await job("/one/opened");
  const first = watch.sweep();
  await looking;
  // The first check has its list already, so only the second one can ask about this one.
  await job("/one/late");
  const second = watch.sweep();
  // Long enough for the second check to begin, had it not waited for the first.
  await watch.opened(opened);
  assert.equal(looks, 1);
  release();
  await first;
  assert.equal(timesAsked("/one/late"), 0);
  await second;
  assert.deepEqual([timesAsked("/one/first"), timesAsked("/one/second")], [1, 1]);
  assert.equal(timesAsked("/one/late"), 1);
});

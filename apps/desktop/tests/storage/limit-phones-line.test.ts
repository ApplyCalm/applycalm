// The yes of a phone the person allows no more, at the reset of the usage limit, before anything told
// the watch that the phone is gone (ARCHITECTURE §8): the app's own runs, line and watch together.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { limitYesOf } from "@applycalm/core/limit-yes";
import { waitingLine } from "@applycalm/core/waiting-line";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import type { YesPhones } from "../../src/main/limit-stands.ts";
import { limitWatch, type LimitWatchOptions } from "../../src/main/limit-watch.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { app, CODEX, LIMIT } from "./limit-line-setup.ts";
import { timers } from "./timers.ts";

/** The app with a phone that is allowed until a test says no more, and its yes for the reset. */
async function desk(signal: AbortSignal) {
  const yesPhones: YesPhones = new Map();
  const at = await app(signal, { yesPhones });
  const { application, afterRun, jobs } = at;
  const yes = await at.workspace(limitYesOf(application));
  const due = Date.parse(yes?.dueAt ?? assert.fail("It waits for a time"));
  const phone = { allowed: true, time: due - 10_000, stood: (): void => undefined };
  const failures: unknown[] = [];
  const { later, ring } = timers();
  const goOn: LimitWatchOptions["goOn"] = (one, stands) =>
    jobs.goOnAtReset(one, async () => {
      const holds = await stands();
      if (holds) phone.stood();
      return holds;
    });
  const watch = limitWatch({
    // The reset is over for the runs, and comes for the watch once a test says so.
    workspace: (effect) =>
      at.workspace(
        Effect.andThen(TestClock.setTime(phone.time), effect).pipe(
          Effect.provide(TestClock.layer()),
        ),
      ),
    yesPhones,
    agentOf: (picked) => runAgent("", CODEX, picked),
    signedInSince: async () => false,
    tabNow: () => ({ user: undefined, formHeld: false, persons: () => false }),
    goOn,
    changed: () => undefined,
    failed: (error) => failures.push(error),
    gone: () => false,
    later,
  });
  assert.equal(await watch.wait(application, afterRun, () => phone.allowed), true);
  await watch.start();
  return {
    ...at,
    phone,
    watch,
    failures,
    /** The reset comes. */
    resets: async () => {
      phone.time = due + 6000;
      await ring();
    },
    joined: () =>
      at.until(async () =>
        (await at.workspace(waitingLine)).some(({ limit }) => limit === afterRun),
      ),
    over: async () => {
      await at.until(() => !jobs.goingOn(application));
      await at.until(async () => (await jobs.line?.view())?.running.length === 0);
    },
  };
}

void test("a removed phone's yes starts nothing from the line", LIMIT, async (t) => {
  const at = await desk(t.signal);
  const { going } = await at.busy();
  await at.resets();
  await at.joined();
  at.phone.allowed = false;
  at.release();
  await going;
  await at.over();
  assert.equal(at.state.turns, 1);
  await at.leftToPerson();
  assert.deepEqual(at.failures, []);
});

void test("a removed phone's yes starts nothing straight away", LIMIT, async (t) => {
  const at = await desk(t.signal);
  // It goes between the last look at the wait and the start of the run.
  at.phone.stood = () => {
    at.phone.allowed = false;
  };
  await at.resets();
  await at.until(() => !at.phone.allowed);
  // A turn that began all the same ends at once.
  at.release();
  await at.over();
  await at.until(async () => (await at.workspace(limitYesOf(at.application))) === undefined);
  assert.equal(at.state.turns, 0);
  await at.leftToPerson();
  assert.deepEqual(at.failures, []);
});

void test("a press at the computer takes the phone's place in the line too", LIMIT, async (t) => {
  const at = await desk(t.signal);
  const { going } = await at.busy();
  assert.equal(await at.watch.wait(at.application, at.afterRun), true);
  at.phone.allowed = false;
  await at.resets();
  await at.joined();
  at.release();
  await going;
  await at.until(async () => (await at.began()) && !at.jobs.goingOn(at.application));
  assert.equal(at.state.turns, 2);
});

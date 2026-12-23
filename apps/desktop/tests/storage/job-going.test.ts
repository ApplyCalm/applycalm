// Comments on the CV changes whose turn never started, which the card would otherwise wait for with
// nothing to press, and what counts as going on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "@applycalm/core/applications";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { endWorkingRuns, goesOn } from "@applycalm/core/resume";
import { runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { askCvChanges } from "../../src/main/cv-ask.ts";
import { type JobRunOptions, jobRuns } from "../../src/main/job-run.ts";
import { link, waiting } from "./cv-changes.ts";
import { emptyServer, setup, words } from "./job-run-setup.ts";

/** An application whose comments wait for their turn, another application, and the app's runs. */
async function asked(change: Partial<JobRunOptions> = {}) {
  const held = await waiting();
  const { workspace, folder, application } = held;
  const { options, application: other } = await setup(workspace, folder, () => fakeHarness([]));
  assert.equal(await askCvChanges(held.files, held.ask), true);
  const jobs = jobRuns({ ...options, changed: () => undefined, ...change });
  const lastEvent = async () => (await workspace(runsOf(application))).at(-1)?.events.at(-1);
  return { workspace, application, other, jobs, lastEvent };
}
const never = Object.assign(() => false, { unsent: () => true });

void test("comments whose turn never starts are noted, and the card waits on the person", async () => {
  const { workspace, application, jobs, lastEvent } = await asked();
  await jobs.goOnUnlessAtWork(application, link, never);
  const last = await lastEvent();
  assert.equal(last?.kind === "ended" && last.reason, "stopped");
  assert.equal(await workspace(statusOf(application)), "needs_you");
  // The note is there already, so another try that starts nothing adds none.
  await jobs.goOnUnlessAtWork(application, link, never);
  assert.deepEqual(await lastEvent(), last);
});

void test("comments whose turn another application's took over say so", async () => {
  const { application, other, jobs, lastEvent } = await asked();
  const reading = Promise.withResolvers<string>();
  const going = jobs.goOnUnlessAtWork(application, reading.promise);
  await jobs.turnThenFit({ application: other, link, turn: words(link), tools: emptyServer });
  reading.resolve(link);
  await going;
  const last = await lastEvent();
  assert.equal(last?.kind === "ended" && last.reason, "otherApplication");
});

void test("comments whose turn fails as it starts are noted too, and the failure rises", async () => {
  const { workspace, application, jobs, lastEvent } = await asked({
    agentOf: () => {
      throw new Error("No agent");
    },
  });
  await assert.rejects(jobs.goOnUnlessAtWork(application, link), /No agent/);
  assert.equal((await lastEvent())?.kind, "ended");
  assert.equal(await workspace(statusOf(application)), "needs_you");
});

void test("a posting that closed as the turn was asked leaves no Try again", async () => {
  const { workspace, application, jobs, lastEvent } = await asked();
  await workspace(keepPostingAnswer(application, "closed"));
  await jobs.goOnUnlessAtWork(application, link);
  assert.equal((await lastEvent())?.kind, "tailorAsked");
});

void test("a request goes on from its first moment, before its link is read, and one with no link starts nothing", async () => {
  const { application, jobs, lastEvent } = await asked();
  const reading = Promise.withResolvers<string | undefined>();
  const going = jobs.goOnUnlessAtWork(application, reading.promise);
  assert.equal(jobs.goingOn(application), true);
  reading.resolve(undefined);
  await going;
  assert.equal(jobs.goingOn(application), false);
  assert.equal((await lastEvent())?.kind, "ended");
});

void test("a turn that goes on after a restart, or after a yes to a provider, counts from its start", async () => {
  const seen: boolean[] = [];
  const failed = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
  const held: Awaited<ReturnType<typeof asked>> = await asked({
    agentOf: () => {
      seen.push(held.jobs.goingOn(held.application));
      throw new Error("No agent");
    },
    takeFailed: (error) => failed.shift()?.resolve(error),
  });
  const [restart, answer] = failed;
  const { workspace, application, jobs } = held;
  await workspace(startRun(application, "codex"));
  await workspace(endWorkingRuns);
  await jobs.goOnAfterRestart(await workspace(goesOn));
  assert.match(String(await restart?.promise), /No agent/);
  assert.deepEqual(seen, [true]);
  assert.equal(jobs.goingOn(application), false);

  const yes = {
    link,
    confirmed: { recipient: { searchModel: null } },
    current: jobs.stillCurrent(application),
  };
  await jobs.answerProvider(application, async () => yes);
  assert.equal(jobs.goingOn(application), true);
  assert.match(String(await answer?.promise), /No agent/);
  assert.equal(jobs.goingOn(application), false);
});

// What an agent schedules for later, as the feed keeps it (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import {
  chooseFollowUp,
  FollowTold,
  NotAtWork,
  PlanKept,
  planFollowUp,
  plannedFollowUp,
  tellOfFollowing,
} from "../src/agent-plans.ts";
import { addApplication } from "../src/applications.ts";
import { endRun, RunEnded, runsOf, startRun } from "../src/runs.ts";
import { moveApplication } from "../src/tracking.ts";
import { atTime, failure, inStore, iso, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Kestrel Maps",
  roleTitle: "Map designer",
  location: null,
  sourceUrl: null,
  status: "in_progress" as const,
};

const begun = Effect.gen(function* () {
  const application = yield* addApplication(JOB);
  return { application, run: yield* startRun(application, "codex") };
});

void test("the days an agent plans are the application's own, and a later turn's take their place", () =>
  inFolder(async (folder) => {
    const { application, run } = await inStore(folder, begun);
    const other = await inStore(folder, addApplication(JOB));
    assert.equal(await inStore(folder, plannedFollowUp(application)), undefined);
    assert.equal(await atTime(folder, NOW, planFollowUp(run, 21)), application);
    const [first] = await inStore(folder, runsOf(application));
    assert.deepEqual(first?.events, [{ kind: "followUpPlan", days: 21, at: iso(NOW) }]);
    assert.equal(await inStore(folder, plannedFollowUp(application)), 21);
    assert.equal(await inStore(folder, plannedFollowUp(other)), undefined);
    await inStore(folder, endRun(run, "ended"));
    const later = await inStore(folder, startRun(application, "codex"));
    await inStore(folder, planFollowUp(later, 10));
    assert.equal(await inStore(folder, plannedFollowUp(application)), 10);
    const kept = (await inStore(folder, runsOf(application))).flatMap(({ events }) => events);
    assert.deepEqual(
      kept.map((event) => event.kind === "followUpPlan" && event.days),
      [10],
    );
  }));

void test("a turn plans once, and an ended one never", () =>
  inFolder(async (folder) => {
    const { application, run } = await inStore(folder, begun);
    await inStore(folder, planFollowUp(run, 21));
    assert.ok((await failure(folder, planFollowUp(run, 14))) instanceof PlanKept);
    assert.equal(await inStore(folder, plannedFollowUp(application)), 21);
    await inStore(folder, endRun(run, "ended"));
    assert.ok((await failure(folder, planFollowUp(run, 14))) instanceof RunEnded);
  }));

void test("once the person went back to their usual day, no turn plans another", () =>
  inFolder(async (folder) => {
    const { application, run } = await inStore(folder, begun);
    await inStore(folder, planFollowUp(run, 21));
    await inStore(folder, chooseFollowUp(application, true));
    assert.equal(await inStore(folder, plannedFollowUp(application)), undefined);
    const [first] = await inStore(folder, runsOf(application));
    assert.equal(first?.events[0]?.kind === "followUpPlan" && first.events[0].usual, true);
    await inStore(folder, endRun(run, "ended"));
    const later = await inStore(folder, startRun(application, "codex"));
    assert.ok((await failure(folder, planFollowUp(later, 14))) instanceof PlanKept);
    assert.equal(await inStore(folder, plannedFollowUp(application)), undefined);
  }));

void test("the person can take the planned day after all, and neither once the form was sent", () =>
  inFolder(async (folder) => {
    const { application, run } = await inStore(folder, begun);
    await atTime(folder, NOW, planFollowUp(run, 21));
    await inStore(folder, chooseFollowUp(application, true));
    await inStore(folder, chooseFollowUp(application, false));
    assert.equal(await inStore(folder, plannedFollowUp(application)), 21);
    const [first] = await inStore(folder, runsOf(application));
    assert.deepEqual(first?.events, [{ kind: "followUpPlan", days: 21, at: iso(NOW) }]);
    await inStore(folder, endRun(run, "ended"));
    await inStore(folder, moveApplication(application, "applied", "2027-01-20"));
    const late = await failure(folder, chooseFollowUp(application, true));
    assert.ok(late instanceof NotAtWork);
    assert.equal(await inStore(folder, plannedFollowUp(application)), 21);
  }));

void test("an application is told once that its employer can be followed", () =>
  inFolder(async (folder) => {
    const { application, run } = await inStore(folder, begun);
    assert.equal(await atTime(folder, NOW, tellOfFollowing(run)), application);
    const [first] = await inStore(folder, runsOf(application));
    assert.deepEqual(first?.events, [{ kind: "followTip", at: iso(NOW) }]);
    await inStore(folder, endRun(run, "ended"));
    const later = await inStore(folder, startRun(application, "codex"));
    assert.ok((await failure(folder, tellOfFollowing(later))) instanceof FollowTold);
  }));

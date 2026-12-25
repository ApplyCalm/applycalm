// Handover briefs and helper agent run lifecycle (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import {
  buildHandoverBrief,
  endHelperRun,
  failHelperRun,
  HelperLimitReached,
  HelperNotFound,
  helperRunStatus,
  helpersOf,
  MAX_HELPERS_PER_RUN,
  NestedHelperRefused,
  readHandoverBrief,
  saveHandoverBrief,
  startHelperRun,
  stopChildRuns,
  stopHelperRun,
} from "@applycalm/core/helpers";
import { keepMessage, toldMessages } from "@applycalm/core/messages";
import { addEntry, type Entry } from "@applycalm/core/profile";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import {
  addRunEvent,
  askSite,
  endRun,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  RunEnded,
  runsOf,
  startRun,
} from "@applycalm/core/runs";
import { endWorkingRuns } from "@applycalm/core/resume";
import { storageLayer } from "@applycalm/core/storage";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { answerCard } from "./site-card.ts";

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

function withFolder(body: (folder: string) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-helpers-"));
  return body(folder).finally(() => rmSync(folder, { recursive: true, force: true }));
}

// Made-up data only (AGENTS.md, rule 8).
const APP = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/harbor-grid/staff-ui",
  status: "in_progress" as const,
};
const JOB = {
  company: "Harbor Grid",
  role: "Staff UI Engineer",
  description: "Build accessible dispatch dashboards for harbor crews.",
  language: "en",
};
const ROLE: Entry = {
  type: "role",
  org: "Cedar Works",
  title: "Senior Frontend Engineer",
  startDate: "2021-01",
  endDate: null,
  bullets: ["Built accessible dispatch tables"],
  skills: ["TypeScript", "React"],
  useInCvs: true,
  roleId: null,
};

async function seedApplication(folder: string) {
  const application = await store(folder, addApplication(APP));
  const entryId = await store(folder, addEntry(ROLE));
  const cvId = await store(
    folder,
    addCv({
      name: "Frontend CV",
      language: "en",
      title: "Staff UI Engineer",
      summary: "Builds accessible web tools.",
      entryIds: [entryId],
      template: "clean-classic",
    }),
  );
  const run = await store(folder, startRun(application, "codex"));
  await store(folder, recordJob(folder, application, JOB));
  await store(
    folder,
    proposeRoute(run, {
      kind: "employer_site",
      url: "https://careers.harborgrid.example/apply/42",
      evidence: "Apply link points to careers.harborgrid.example.",
    }),
  );
  await store(folder, askSite(run, "careers.harborgrid.example"));
  await store(
    folder,
    answerCard(application, { domain: "careers.harborgrid.example", confirmed: true }),
  );
  await store(
    folder,
    proposeCv(run, {
      cv: cvId,
      reasons: ["Matches UI systems"],
      fit: { strengths: ["Design systems"], gaps: ["No maritime telemetry"] },
    }),
  );
  await store(folder, chooseCv(application, cvId, "en"));
  await store(folder, keepTailoring(run, []));
  await store(folder, approveTailoring(application, [], "/tmp/private/harbor-grid-cv.pdf"));
  const q1 = await store(
    folder,
    askQuestion(run, { question: "Earliest start date?", draft: "Two weeks", saveable: true }),
  );
  await store(folder, answerQuestion(application, { number: q1, text: "Next month", save: false }));
  await store(folder, askQuestion(run, { question: "Need relocation?", saveable: false }));
  await store(folder, addRunEvent(run, { kind: "agent", text: "Tailored CV is ready." }));
  await store(folder, keepMessage(application, "Please mention my accessibility work."));
  return { application, cvId, run };
}

void test("buildHandoverBrief summarizes application state, approved CV, questions, sites, and messages without helper runs", () =>
  withFolder(async (folder) => {
    const { application, cvId, run } = await seedApplication(folder);
    const brief = await store(folder, buildHandoverBrief(application));
    assert.equal(brief.applicationId, application);
    assert.equal(brief.company, "Harbor Grid");
    assert.equal(brief.roleTitle, "Staff UI Engineer");
    assert.equal(brief.route, "employer_site");
    assert.deepEqual(brief.approvedCv, {
      id: cvId,
      name: "Frontend CV",
      file: "harbor-grid-cv.pdf",
    });
    assert.deepEqual(brief.confirmedSites, ["careers.harborgrid.example"]);
    assert.deepEqual(brief.answeredQuestions, [
      { question: "Earliest start date?", answer: "Next month" },
    ]);
    assert.deepEqual(brief.openQuestions, ["Need relocation?"]);
    assert.ok(brief.recentMessages.some((m) => m.who === "agent" && m.text.includes("Tailored")));
    assert.ok(
      brief.recentMessages.some((m) => m.who === "user" && m.text.includes("accessibility")),
    );

    assert.equal(await store(folder, readHandoverBrief(run)), null);
    await store(folder, saveHandoverBrief(run, brief));
    assert.deepEqual(await store(folder, readHandoverBrief(run)), brief);
  }));

/** The person takes back every site they confirmed. */
async function takeBack(folder: string) {
  for (const { id } of await store(folder, listConfirmedSites))
    await store(folder, revokeConfirmedSite(id));
}

void test("a brief made while no site is confirmed holds the agent's words from before the first one, and none from later on", () =>
  withFolder(async (folder) => {
    const { application, cvId, run } = await seedApplication(folder);
    await store(folder, endRun(run, "ended"));
    const fill = await store(folder, startRun(application, "codex"));
    const said = "Your CV says you led the dispatch rebuild.";
    const opened = {
      kind: "step",
      step: "openedJob",
      detail: "careers.harborgrid.example",
    } as const;
    await store(folder, addRunEvent(fill, opened));
    await store(folder, addRunEvent(fill, { kind: "agent", text: said }));
    const words = async () => {
      const { recentMessages } = await store(folder, buildHandoverBrief(application));
      return recentMessages.map(({ text }) => text);
    };
    assert.ok((await words()).includes(said));
    await takeBack(folder);
    const brief = await store(folder, buildHandoverBrief(application));
    const { approvedCv, answeredQuestions, openQuestions, confirmedSites } = brief;
    assert.deepEqual(
      { approvedCv, answeredQuestions, openQuestions, confirmedSites },
      { approvedCv: null, answeredQuestions: [], openQuestions: [], confirmedSites: [] },
    );
    const left = await words();
    assert.ok(!left.includes(said));
    assert.ok(left.includes("Apply link points to careers.harborgrid.example."));
    assert.ok(left.includes("Please mention my accessibility work."));
    // A site confirmed again gives them all back.
    const again = await store(folder, startRun(application, "codex"));
    await store(folder, askSite(again, "careers.harborgrid.example"));
    await store(
      folder,
      answerCard(application, { domain: "careers.harborgrid.example", confirmed: true }),
    );
    assert.ok((await words()).includes(said));
    assert.equal((await store(folder, buildHandoverBrief(application))).approvedCv?.id, cvId);
  }));

void test("helper runs stay scoped to parent run, refuse nesting and over-limit, and stop when parent stops", () =>
  withFolder(async (folder) => {
    const appA = await store(folder, addApplication(APP));
    const appB = await store(folder, addApplication(APP));
    const parentA = await store(folder, startRun(appA, "codex"));
    const parentB = await store(folder, startRun(appB, "codex"));

    const child = await store(
      folder,
      startHelperRun(parentA, {
        harness: "codex",
        modelLabel: "gpt-5.4-mini",
      }),
    );
    assert.equal(child.applicationId, appA);

    // Helper runs must not appear as top-level runs in runsOf() or skew toldMessages().
    const topRuns = await store(folder, runsOf(appA));
    assert.deepEqual(
      topRuns.map((r) => r.id),
      [parentA],
    );
    await store(folder, keepMessage(appA, "Check the second bullet too."));
    const told = await store(folder, toldMessages(appA));
    assert.deepEqual(told.newMessages, ["Check the second bullet too."]);

    // Nested helper delegation is refused.
    const nestedErr = await store(
      folder,
      Effect.flip(startHelperRun(child.id, { harness: "codex" })),
    );
    assert.equal(nestedErr instanceof NestedHelperRefused, true);

    // Parent B cannot inspect Parent A's helper run.
    const crossErr = await store(folder, Effect.flip(helperRunStatus(parentB, child.id)));
    assert.equal(crossErr instanceof HelperNotFound, true);

    // Parent A sees working status, then completed result.
    const working = await store(folder, helperRunStatus(parentA, child.id));
    assert.equal(working.status, "working");
    assert.equal(working.result, null);

    await store(folder, endHelperRun(child.id, "Summary looks concise and factual."));
    const done = await store(folder, helperRunStatus(parentA, child.id));
    assert.equal(done.status, "ended");
    assert.equal(done.result, "Summary looks concise and factual.");

    // Create helpers up to MAX_HELPERS_PER_RUN, then hit HelperLimitReached.
    for (let i = 1; i < MAX_HELPERS_PER_RUN; i++) {
      await store(folder, startHelperRun(parentA, { harness: "codex" }));
    }
    const limitErr = await store(
      folder,
      Effect.flip(startHelperRun(parentA, { harness: "codex" })),
    );
    assert.equal(limitErr instanceof HelperLimitReached, true);

    // Stopping parentA stops all remaining working child helpers.
    const stopped = await store(folder, stopChildRuns(parentA, "stopped"));
    assert.equal(stopped, MAX_HELPERS_PER_RUN - 1);

    // Ended parent run cannot start new helpers.
    await store(folder, endRun(parentA, "ended"));
    const endedErr = await store(
      folder,
      Effect.flip(startHelperRun(parentA, { harness: "codex" })),
    );
    assert.equal(endedErr instanceof RunEnded, true);
  }));

void test("a helper run holding an event of a kind this build doesn't know still answers with its result", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const child = await store(folder, startHelperRun(parent, { harness: "codex" }));
    await store(folder, endHelperRun(child.id, "Summary looks concise and factual."));
    // An event a newer build saved, of a kind this build has no schema for.
    const later = JSON.stringify({
      kind: "laterKind",
      at: "2026-12-20T09:30:00.000Z",
      note: "Kept.",
    });
    const addLater = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        UPDATE agent_runs SET events_json = json_insert(events_json, '$[#]', json(${later}))
        WHERE id = ${child.id}
      `;
    });
    await store(folder, addLater);
    const done = await store(folder, helperRunStatus(parent, child.id));
    assert.equal(done.status, "ended");
    assert.equal(done.result, "Summary looks concise and factual.");
  }));

const TASK = "Check the gaps.";

void test("an application's helpers keep their task, how they ended, who stopped them and their result", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const other = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const elsewhere = await store(folder, startRun(other, "codex"));
    const start = async (run: number, task?: string) =>
      (await store(folder, startHelperRun(run, { harness: "codex", task }))).id;
    const done = await start(parent, TASK);
    const failed = await start(parent, "Compare the roles.");
    const byPerson = await start(parent, "Read the skills.");
    const withTurn = await start(parent, "Read the education.");
    const unnamed = await start(parent);
    await start(elsewhere, "Another application's.");
    await store(folder, endHelperRun(done, "No gap."));
    await store(folder, failHelperRun(failed, "outOfTime"));
    await store(folder, stopHelperRun(byPerson, "byPerson"));
    // A second stop, as the turn's end makes, leaves the person's as it was.
    await store(folder, stopHelperRun(byPerson, "stopped"));
    const before = await store(folder, helpersOf(application));
    assert.deepEqual(
      before.map(({ id, run, task, state, why, result }) => [id, run, task, state, why, result]),
      [
        [done, parent, TASK, "finished", null, "No gap."],
        [failed, parent, "Compare the roles.", "failed", "outOfTime", null],
        [byPerson, parent, "Read the skills.", "byPerson", null, null],
        [withTurn, parent, "Read the education.", "working", null, null],
        [unnamed, parent, null, "working", null, null],
      ],
    );
    assert.equal(before[3]?.endedAt, null);
    assert.notEqual(before[0]?.endedAt, null);

    await store(folder, stopChildRuns(parent, "stopped"));
    const later = await store(folder, helpersOf(application));
    assert.deepEqual(
      later.map(({ state }) => state),
      ["finished", "failed", "byPerson", "turnEnded", "turnEnded"],
    );
    // The app closed on the other application's helper, and its next start says so.
    await store(folder, endWorkingRuns);
    const [closed] = await store(folder, helpersOf(other));
    assert.equal(closed?.state, "appClosed");
    assert.equal(closed?.task, "Another application's.");
  }));

void test("the asking run hears that the person stopped its helper, and no other end reads so", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const input = { harness: "codex", task: TASK };
    const first = await store(folder, startHelperRun(parent, input));
    const second = await store(folder, startHelperRun(parent, input));
    await store(folder, stopHelperRun(first.id, "byPerson"));
    await store(folder, stopHelperRun(second.id, "stopped"));
    const heard = await store(folder, helperRunStatus(parent, first.id));
    assert.deepEqual([heard.status, heard.result, heard.byPerson], ["ended", null, true]);
    const cut = await store(folder, helperRunStatus(parent, second.id));
    assert.deepEqual([cut.status, cut.result, cut.byPerson], ["ended", null, false]);
    const missing = await store(folder, Effect.flip(stopHelperRun(parent, "byPerson")));
    assert.equal(missing instanceof HelperNotFound, true);
  }));

/** Keeps helper `id` as a build from before the app kept a helper's task and end left it. */
const keptBefore = (id: number, state: "ended" | "failed", events: readonly unknown[] = []) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const ended = { state, events_json: JSON.stringify(events), ended_at: "2026-12-20T09:00:00Z" };
    yield* sql`UPDATE agent_runs SET ${sql.update(ended)} WHERE id = ${id}`;
  });

void test("a helper an earlier build kept with no answer and no end does not read as finished", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const start = async () =>
      (await store(folder, startHelperRun(parent, { harness: "codex" }))).id;
    const at = "2026-12-20T09:00:00Z";
    await store(folder, keptBefore(await start(), "ended"));
    await store(
      folder,
      keptBefore(await start(), "ended", [{ kind: "agent", text: "No gap.", at }]),
    );
    await store(folder, keptBefore(await start(), "failed"));
    // This build keeps the task, so a helper it finished with no answer is known to have finished.
    const silent = await store(folder, startHelperRun(parent, { harness: "codex", task: TASK }));
    await store(folder, endHelperRun(silent.id));
    assert.deepEqual(
      (await store(folder, helpersOf(application))).map(({ state, why }) => [state, why]),
      [
        ["unknown", null],
        ["finished", null],
        ["failed", null],
        ["finished", null],
      ],
    );
  }));

void test("a helper cut off as the app quits says so, unless the person stopped it before", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const input = { harness: "codex", task: TASK };
    const [first, second] = [
      await store(folder, startHelperRun(parent, input)),
      await store(folder, startHelperRun(parent, input)),
    ];
    await store(folder, startHelperRun(parent, input));
    await store(folder, stopHelperRun(first.id, "byPerson"));
    await store(folder, stopHelperRun(second.id, "appClosed"));
    assert.equal(await store(folder, stopChildRuns(parent, "appClosed")), 1);
    assert.deepEqual(
      (await store(folder, helpersOf(application))).map(({ state }) => state),
      ["byPerson", "appClosed", "appClosed"],
    );
  }));

const OPUS = {
  cli: "claude" as const,
  account: null,
  accountName: null,
  model: "claude/opus",
  effort: "high",
  serviceTier: null,
};

void test("a helper names the agent that did its work, and one from before the app kept that names none", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const named = { harness: "claude", modelLabel: "claude/opus", task: TASK, agent: OPUS };
    await store(folder, startHelperRun(parent, named));
    await store(folder, startHelperRun(parent, { harness: "codex", task: TASK }));
    const helpers = await store(folder, helpersOf(application));
    assert.deepEqual(
      helpers.map(({ agent, asker }) => [agent, asker]),
      [
        [OPUS, "agent"],
        [null, "agent"],
      ],
    );
  }));

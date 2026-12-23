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
  workedOn,
} from "@applycalm/core/helpers";
import { keepMessage, toldMessages } from "@applycalm/core/messages";
import { addEntry, type Entry } from "@applycalm/core/profile";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import {
  addRunEvent,
  askSite,
  endRun,
  proposeRoute,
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

    await store(folder, endHelperRun(child.id, "ended", "Summary looks concise and factual."));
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
    const stopped = await store(folder, stopChildRuns(parentA));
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
    await store(folder, endHelperRun(child.id, "ended", "Summary looks concise and factual."));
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
    await store(folder, endHelperRun(done, "ended", "No gap."));
    await store(folder, endHelperRun(failed, "failed"));
    await store(folder, stopHelperRun(byPerson, "byPerson"));
    // A second stop, as the turn's end makes, leaves the person's as it was.
    await store(folder, stopHelperRun(byPerson, "stopped"));
    const before = await store(folder, helpersOf(application));
    assert.deepEqual(
      before.map(({ id, run, task, state, result }) => ({ id, run, task, state, result })),
      [
        { id: done, run: parent, task: TASK, state: "finished", result: "No gap." },
        { id: failed, run: parent, task: "Compare the roles.", state: "failed", result: null },
        { id: byPerson, run: parent, task: "Read the skills.", state: "byPerson", result: null },
        { id: withTurn, run: parent, task: "Read the education.", state: "working", result: null },
        { id: unnamed, run: parent, task: null, state: "working", result: null },
      ],
    );
    assert.equal(before[3]?.endedAt, null);
    assert.notEqual(before[0]?.endedAt, null);

    await store(folder, stopChildRuns(parent));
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

void test("who worked on an application names each agent once with its helpers, and nobody where none helped", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const runWith = async (model: string) => {
      const run = await store(folder, startRun(application, "codex"));
      const agent = { account: null, accountName: null, model, effort: "high", serviceTier: null };
      await store(folder, addRunEvent(run, { kind: "agentUsed", ...agent }));
      return run;
    };
    await runWith("gpt-6.2-sol");
    assert.deepEqual(await store(folder, workedOn(application)), []);
    await runWith("gpt-6.2-luna");
    const third = await runWith("gpt-6.2-sol");
    const helper = await store(folder, startHelperRun(third, { harness: "codex", task: TASK }));
    const worked = await store(folder, workedOn(application));
    assert.deepEqual(
      worked.map(({ agent, helpers }) => [agent.model, helpers.map(({ id }) => id)]),
      [
        ["gpt-6.2-sol", [helper.id]],
        ["gpt-6.2-luna", []],
      ],
    );
  }));

void test("an account renamed between two runs is one agent, under its latest name", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const runAs = async (accountName: string) => {
      const run = await store(folder, startRun(application, "codex"));
      const traits = { model: "gpt-6.2-sol", effort: null, serviceTier: null };
      const account = { account: "made-up-account", accountName };
      await store(folder, addRunEvent(run, { kind: "agentUsed", ...account, ...traits }));
      return store(folder, startHelperRun(run, { harness: "codex", task: TASK }));
    };
    const [first, second] = [await runAs("Work"), await runAs("Garden work")];
    const worked = await store(folder, workedOn(application));
    assert.deepEqual(
      worked.map(({ agent, helpers }) => [agent.accountName, helpers.map(({ id }) => id)]),
      [["Garden work", [first.id, second.id]]],
    );
  }));

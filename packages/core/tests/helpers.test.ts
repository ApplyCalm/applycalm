// Handover briefs and helper agent run lifecycle (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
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
import { keepMessage, takeMessages, toldMessages } from "@applycalm/core/messages";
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
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { chooseCv, proposeCv } from "@applycalm/core/fit";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { inFolder } from "./folder.ts";
import { answerCard } from "./site-card.ts";
import { inStore } from "./test-store.ts";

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
  const application = await inStore(folder, addApplication(APP));
  const entryId = await inStore(folder, addEntry(ROLE));
  const cvId = await inStore(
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
  const run = await inStore(folder, startRun(application, "codex"));
  await inStore(folder, recordJob(folder, application, JOB));
  await inStore(
    folder,
    proposeRoute(run, {
      kind: "employer_site",
      url: "https://careers.harborgrid.example/apply/42",
      evidence: "Apply link points to careers.harborgrid.example.",
    }),
  );
  await inStore(folder, askSite(run, "careers.harborgrid.example"));
  await inStore(
    folder,
    answerCard(application, { domain: "careers.harborgrid.example", confirmed: true }),
  );
  await inStore(
    folder,
    proposeCv(run, {
      cv: cvId,
      reasons: ["Matches UI systems"],
      fit: { strengths: ["Design systems"], gaps: ["No maritime telemetry"] },
    }),
  );
  await inStore(folder, chooseCv(application, cvId, "en"));
  await inStore(folder, keepTailoring(run, []));
  await inStore(folder, approveTailoring(application, [], "/tmp/private/harbor-grid-cv.pdf"));
  const q1 = await inStore(
    folder,
    askQuestion(run, { question: "Earliest start date?", draft: "Two weeks", saveable: true }),
  );
  await inStore(
    folder,
    answerQuestion(application, { number: q1, text: "Next month", save: false }),
  );
  await inStore(folder, askQuestion(run, { question: "Need relocation?", saveable: false }));
  await inStore(folder, addRunEvent(run, { kind: "agent", text: "Tailored CV is ready." }));
  await inStore(folder, keepMessage(application, "Please mention my accessibility work."));
  return { application, cvId, run };
}

void test("buildHandoverBrief summarizes application state, approved CV, questions, sites, and messages without helper runs", () =>
  inFolder(async (folder) => {
    const { application, cvId, run } = await seedApplication(folder);
    const helper = await inStore(folder, startHelperRun(run, { harness: "codex" }));
    const result = "The helper found three missing labels.";
    await inStore(folder, endHelperRun(helper.id, result));
    const brief = await inStore(folder, buildHandoverBrief(application));
    assert.ok(!JSON.stringify(brief).includes(result));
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

    assert.equal(await inStore(folder, readHandoverBrief(run)), null);
    await inStore(folder, saveHandoverBrief(run, brief));
    assert.deepEqual(await inStore(folder, readHandoverBrief(run)), brief);
  }));

/** The person takes back every site they confirmed. */
async function takeBack(folder: string) {
  for (const { id } of await inStore(folder, listConfirmedSites))
    await inStore(folder, revokeConfirmedSite(id));
}

void test("a brief made while no site is confirmed holds the agent's words from before the first one, and none from later on", () =>
  inFolder(async (folder) => {
    const { application, cvId, run } = await seedApplication(folder);
    await inStore(folder, endRun(run, "ended"));
    const fill = await inStore(folder, startRun(application, "codex"));
    const said = "Your CV says you led the dispatch rebuild.";
    const opened = {
      kind: "step",
      step: "openedJob",
      detail: "careers.harborgrid.example",
    } as const;
    await inStore(folder, addRunEvent(fill, opened));
    await inStore(folder, addRunEvent(fill, { kind: "agent", text: said }));
    const words = async () => {
      const { recentMessages } = await inStore(folder, buildHandoverBrief(application));
      return recentMessages.map(({ text }) => text);
    };
    assert.ok((await words()).includes(said));
    await takeBack(folder);
    const brief = await inStore(folder, buildHandoverBrief(application));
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
    const again = await inStore(folder, startRun(application, "codex"));
    await inStore(folder, askSite(again, "careers.harborgrid.example"));
    await inStore(
      folder,
      answerCard(application, { domain: "careers.harborgrid.example", confirmed: true }),
    );
    assert.ok((await words()).includes(said));
    assert.equal((await inStore(folder, buildHandoverBrief(application))).approvedCv?.id, cvId);
  }));

void test("helper runs stay scoped to parent run, refuse nesting and over-limit, and stop when parent stops", () =>
  inFolder(async (folder) => {
    const appA = await inStore(folder, addApplication(APP));
    const appB = await inStore(folder, addApplication(APP));
    const parentA = await inStore(folder, startRun(appA, "codex"));
    const parentB = await inStore(folder, startRun(appB, "codex"));

    const child = await inStore(
      folder,
      startHelperRun(parentA, {
        harness: "codex",
        modelLabel: "gpt-5.4-mini",
      }),
    );
    assert.equal(child.applicationId, appA);

    // Helper runs must not appear as top-level runs in runsOf().
    const topRuns = await inStore(folder, runsOf(appA));
    assert.deepEqual(
      topRuns.map((r) => r.id),
      [parentA],
    );
    const message = "Check the second bullet too.";
    await inStore(folder, keepMessage(appA, message));
    assert.deepEqual((await inStore(folder, takeMessages(appA))).newMessages, [message]);

    // Nested helper delegation is refused.
    const nestedErr = await inStore(
      folder,
      Effect.flip(startHelperRun(child.id, { harness: "codex" })),
    );
    assert.equal(nestedErr instanceof NestedHelperRefused, true);

    // Parent B cannot inspect Parent A's helper run.
    const crossErr = await inStore(folder, Effect.flip(helperRunStatus(parentB, child.id)));
    assert.equal(crossErr instanceof HelperNotFound, true);

    // Parent A sees working status, then completed result.
    const working = await inStore(folder, helperRunStatus(parentA, child.id));
    assert.equal(working.status, "working");
    assert.equal(working.result, null);

    await inStore(folder, endHelperRun(child.id, "Summary looks concise and factual."));
    const done = await inStore(folder, helperRunStatus(parentA, child.id));
    assert.equal(done.status, "ended");
    assert.equal(done.result, "Summary looks concise and factual.");

    // Create helpers up to MAX_HELPERS_PER_RUN, then hit HelperLimitReached.
    for (let i = 1; i < MAX_HELPERS_PER_RUN; i++) {
      await inStore(folder, startHelperRun(parentA, { harness: "codex" }));
    }
    const limitErr = await inStore(
      folder,
      Effect.flip(startHelperRun(parentA, { harness: "codex" })),
    );
    assert.equal(limitErr instanceof HelperLimitReached, true);

    // Stopping parentA stops all remaining working child helpers.
    const stopped = await inStore(folder, stopChildRuns(parentA, "stopped"));
    assert.equal(stopped, MAX_HELPERS_PER_RUN - 1);

    // The helper that did its work is no answer to the message its stopped parent took.
    await inStore(folder, endRun(parentA, "failed", { kind: "ended", reason: "stopped" }));
    assert.deepEqual((await inStore(folder, toldMessages(appA))).newMessages, [message]);

    // Ended parent run cannot start new helpers.
    const endedErr = await inStore(
      folder,
      Effect.flip(startHelperRun(parentA, { harness: "codex" })),
    );
    assert.equal(endedErr instanceof RunEnded, true);
  }));

void test("a helper run holding an event of a kind this build doesn't know still answers with its result", () =>
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(APP));
    const parent = await inStore(folder, startRun(application, "codex"));
    const child = await inStore(folder, startHelperRun(parent, { harness: "codex" }));
    await inStore(folder, endHelperRun(child.id, "Summary looks concise and factual."));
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
    await inStore(folder, addLater);
    const done = await inStore(folder, helperRunStatus(parent, child.id));
    assert.equal(done.status, "ended");
    assert.equal(done.result, "Summary looks concise and factual.");
  }));

const TASK = "Check the gaps.";

void test("an application's helpers keep their task, how they ended, who stopped them and their result", () =>
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(APP));
    const other = await inStore(folder, addApplication(APP));
    const parent = await inStore(folder, startRun(application, "codex"));
    const elsewhere = await inStore(folder, startRun(other, "codex"));
    const start = async (run: number, task?: string) =>
      (await inStore(folder, startHelperRun(run, { harness: "codex", task }))).id;
    const done = await start(parent, TASK);
    const failed = await start(parent, "Compare the roles.");
    const byPerson = await start(parent, "Read the skills.");
    const withTurn = await start(parent, "Read the education.");
    const unnamed = await start(parent);
    await start(elsewhere, "Another application's.");
    await inStore(folder, endHelperRun(done, "No gap."));
    await inStore(folder, failHelperRun(failed, "outOfTime"));
    await inStore(folder, stopHelperRun(byPerson, "byPerson"));
    // A second stop, as the turn's end makes, leaves the person's as it was.
    await inStore(folder, stopHelperRun(byPerson, "stopped"));
    const before = await inStore(folder, helpersOf(application));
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

    await inStore(folder, stopChildRuns(parent, "stopped"));
    const later = await inStore(folder, helpersOf(application));
    assert.deepEqual(
      later.map(({ state }) => state),
      ["finished", "failed", "byPerson", "turnEnded", "turnEnded"],
    );
    // The app closed on the other application's helper, and its next start says so.
    await inStore(folder, endWorkingRuns);
    const [closed] = await inStore(folder, helpersOf(other));
    assert.equal(closed?.state, "appClosed");
    assert.equal(closed?.task, "Another application's.");
  }));

void test("the asking run hears that the person stopped its helper, and no other end reads so", () =>
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(APP));
    const parent = await inStore(folder, startRun(application, "codex"));
    const input = { harness: "codex", task: TASK };
    const first = await inStore(folder, startHelperRun(parent, input));
    const second = await inStore(folder, startHelperRun(parent, input));
    await inStore(folder, stopHelperRun(first.id, "byPerson"));
    await inStore(folder, stopHelperRun(second.id, "stopped"));
    const heard = await inStore(folder, helperRunStatus(parent, first.id));
    assert.deepEqual([heard.status, heard.result, heard.byPerson], ["ended", null, true]);
    const cut = await inStore(folder, helperRunStatus(parent, second.id));
    assert.deepEqual([cut.status, cut.result, cut.byPerson], ["ended", null, false]);
    const missing = await inStore(folder, Effect.flip(stopHelperRun(parent, "byPerson")));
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
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(APP));
    const parent = await inStore(folder, startRun(application, "codex"));
    const start = async () =>
      (await inStore(folder, startHelperRun(parent, { harness: "codex" }))).id;
    const at = "2026-12-20T09:00:00Z";
    await inStore(folder, keptBefore(await start(), "ended"));
    await inStore(
      folder,
      keptBefore(await start(), "ended", [{ kind: "agent", text: "No gap.", at }]),
    );
    await inStore(folder, keptBefore(await start(), "failed"));
    // This build keeps the task, so a helper it finished with no answer is known to have finished.
    const silent = await inStore(folder, startHelperRun(parent, { harness: "codex", task: TASK }));
    await inStore(folder, endHelperRun(silent.id));
    assert.deepEqual(
      (await inStore(folder, helpersOf(application))).map(({ state, why }) => [state, why]),
      [
        ["unknown", null],
        ["finished", null],
        ["failed", null],
        ["finished", null],
      ],
    );
  }));

void test("a helper cut off as the app quits says so, unless the person stopped it before", () =>
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(APP));
    const parent = await inStore(folder, startRun(application, "codex"));
    const input = { harness: "codex", task: TASK };
    const [first, second] = [
      await inStore(folder, startHelperRun(parent, input)),
      await inStore(folder, startHelperRun(parent, input)),
    ];
    await inStore(folder, startHelperRun(parent, input));
    await inStore(folder, stopHelperRun(first.id, "byPerson"));
    await inStore(folder, stopHelperRun(second.id, "appClosed"));
    assert.equal(await inStore(folder, stopChildRuns(parent, "appClosed")), 1);
    assert.deepEqual(
      (await inStore(folder, helpersOf(application))).map(({ state }) => state),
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
  inFolder(async (folder) => {
    const application = await inStore(folder, addApplication(APP));
    const parent = await inStore(folder, startRun(application, "codex"));
    const named = { harness: "claude", modelLabel: "claude/opus", task: TASK, agent: OPUS };
    await inStore(folder, startHelperRun(parent, named));
    await inStore(folder, startHelperRun(parent, { harness: "codex", task: TASK }));
    const helpers = await inStore(folder, helpersOf(application));
    assert.deepEqual(
      helpers.map(({ agent, asker }) => [agent, asker]),
      [
        [OPUS, "agent"],
        [null, "agent"],
      ],
    );
  }));

// The fit card's CV: the agent proposes one of the person's CVs for the job, and only the person's
// choice sets it (ARCHITECTURE §7, step 2). Claude chose the shapes while the owner was away.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Layer, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { addApplication, recordJob, type NewApplication } from "../src/applications.ts";
import { addCv, type Cv, CvNotFound, listCvs } from "../src/cvs.ts";
import {
  chooseCv,
  cvsForAgent,
  CvProposal,
  FitOpen,
  JobNotRecorded,
  NoFitProposed,
  proposeCv,
} from "../src/fit.ts";
import { addEntry, type Entry } from "../src/profile.ts";
import { askSite, proposeRoute, runsOf, SiteAskOpen, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, plain, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const KESTREL: NewApplication = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "in_progress",
};
const JOB = {
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  description: "Kestrel Maps draws the delivery maps couriers read on their phones.",
  fit: { strengths: ["Five years of map front ends"], gaps: ["No Vue 3"] },
};
const ROLE: Entry = {
  type: "role",
  org: "Lumen Atlas",
  title: "Frontend Engineer",
  startDate: "2021-03",
  endDate: null,
  bullets: ["Built the map renderer couriers use in 12 cities"],
  skills: ["TypeScript", "WebGL"],
  useInCvs: true,
  roleId: null,
};
const KEPT_OUT: Entry = { ...ROLE, title: "Night courier", useInCvs: false };
const cvOf = (name: string, entryIds: readonly number[]): Cv => ({
  name,
  language: "en",
  title: "Frontend engineer",
  summary: "Frontend engineer who draws maps.",
  entryIds,
  template: "clean-classic",
});
const REASONS = ["It leads with the map renderer, which this job owns", "It is in English"];

// 2026-12-03 at 09:30 UTC, then a minute at a time, so each saved time is known.
const NOW = Date.UTC(2026, 11, 3, 9, 30);
const MINUTE = 60_000;
const iso = (at: number) => new Date(at).toISOString();
const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());
const atTime = <A, E>(
  folder: string,
  at: number,
  effect: Effect.Effect<A, E, SqlClient.SqlClient>,
) => run(withClock(folder), TestClock.setTime(at).pipe(Effect.andThen(effect)));
const failure = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), Effect.flip(effect));

/** An application whose job is recorded, a run of it, and two CVs, at NOW. */
const recorded = async (folder: string) => {
  const application = await atTime(folder, NOW, addApplication(KESTREL));
  await atTime(folder, NOW, recordJob(folder, application, JOB));
  const runId = await atTime(folder, NOW, startRun(application, "codex"));
  const role = await atTime(folder, NOW, addEntry(ROLE));
  const maps = await atTime(folder, NOW, addCv(cvOf("Maps", [role])));
  const support = await atTime(folder, NOW, addCv(cvOf("Support", [role])));
  return { application, runId, maps, support };
};

const columns = (folder: string) =>
  run(
    storageLayer(folder),
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT status, cv_id AS cv FROM applications`);
    }),
  );

void test("the agent reads each CV with the entries it shows, leaving out those kept out of CVs", () =>
  inFolder(async (folder) => {
    const role = await atTime(folder, NOW, addEntry(ROLE));
    const night = await atTime(folder, NOW, addEntry(KEPT_OUT));
    const cv = await atTime(folder, NOW, addCv(cvOf("Maps", [night, role])));
    assert.deepEqual(await run(storageLayer(folder), cvsForAgent), [
      {
        id: cv,
        name: "Maps",
        language: "en",
        title: "Frontend engineer",
        summary: "Frontend engineer who draws maps.",
        entryIds: [role],
        lastUsedAt: null,
      },
    ]);
  }));

void test("a proposal keeps the CV and why in the run's feed, and the fit card waits on the person", () =>
  inFolder(async (folder) => {
    const { application, runId, support } = await recorded(folder);
    await atTime(folder, NOW + MINUTE, proposeCv(runId, { cv: support, reasons: REASONS }));
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events, [
      { kind: "fit", cv: support, reasons: REASONS, at: iso(NOW + MINUTE) },
    ]);
    assert.deepEqual(await columns(folder), [{ status: "needs_you", cv: null }]);
  }));

void test("a CV that is not the person's, or a job not read yet, is refused, and nothing is kept", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    const unknown = await failure(folder, proposeCv(runId, { cv: maps + 100, reasons: REASONS }));
    assert.ok(unknown instanceof CvNotFound);
    const unread = await atTime(folder, NOW, addApplication(KESTREL));
    const unreadRun = await atTime(folder, NOW, startRun(unread, "codex"));
    const early = await failure(folder, proposeCv(unreadRun, { cv: maps, reasons: REASONS }));
    assert.ok(early instanceof JobNotRecorded);
    const runs = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(
      runs.flatMap((kept) => kept.events),
      [],
    );
  }));

void test("while a fit card or a site question waits on the person, the run proposes no CV", () =>
  inFolder(async (folder) => {
    const { runId, maps, support } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS }));
    const again = await failure(folder, proposeCv(runId, { cv: support, reasons: REASONS }));
    assert.ok(again instanceof FitOpen);

    const other = await inSecond(folder);
    const asked = await failure(folder, proposeCv(other.runId, { cv: maps, reasons: REASONS }));
    assert.ok(asked instanceof SiteAskOpen);
  }));

/** A second recorded application of the folder, whose run asks about its site. */
const inSecond = async (folder: string) => {
  const application = await atTime(folder, NOW, addApplication(KESTREL));
  await atTime(folder, NOW, recordJob(folder, application, JOB));
  const runId = await atTime(folder, NOW, startRun(application, "codex"));
  const url = "https://apply.workable.example/kestrel-maps/j/frontend-maps";
  await atTime(folder, NOW, proposeRoute(runId, { kind: "employer_site", url, evidence: "x" }));
  await atTime(folder, NOW, askSite(runId, "apply.workable.example"));
  return { application, runId };
};

void test("the person's choice sets the application's CV, marks it used, and the agent works on", () =>
  inFolder(async (folder) => {
    const { application, runId, maps, support } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: support, reasons: REASONS }));
    await atTime(folder, NOW + MINUTE, chooseCv(application, maps));
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events.at(-1), { kind: "cvChoice", cv: maps, at: iso(NOW + MINUTE) });
    assert.deepEqual(await columns(folder), [{ status: "in_progress", cv: maps }]);
    const used = await run(storageLayer(folder), listCvs);
    assert.deepEqual(
      used.map((cv) => [cv.id, cv.lastUsedAt]),
      [
        [maps, iso(NOW + MINUTE)],
        [support, null],
      ],
    );
  }));

void test("a choice with no fit card waiting, or of a CV that is not there, changes nothing", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    const none = await failure(folder, chooseCv(application, maps));
    assert.ok(none instanceof NoFitProposed);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS }));
    const gone = await failure(folder, chooseCv(application, maps + 100));
    assert.ok(gone instanceof CvNotFound);
    const twice = await failure(
      folder,
      Effect.andThen(chooseCv(application, maps), chooseCv(application, maps)),
    );
    assert.ok(twice instanceof NoFitProposed);
    assert.deepEqual(await columns(folder), [{ status: "in_progress", cv: maps }]);
  }));

void test("a proposal gives one to six reasons, each one short line", () => {
  const valid = Schema.is(CvProposal);
  assert.equal(valid({ cv: 1, reasons: REASONS }), true);
  assert.equal(valid({ cv: 1, reasons: [] }), false);
  assert.equal(valid({ cv: 1, reasons: Array.from({ length: 7 }, () => "Short") }), false);
  assert.equal(valid({ cv: 1, reasons: ["x".repeat(301)] }), false);
});

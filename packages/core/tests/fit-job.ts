// What the tests of the fit card share: a made-up job and CVs, and a clock that stands still, so
// each saved time is known.
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { addApplication, recordJob, type NewApplication } from "../src/applications.ts";
import { addCv, type Cv } from "../src/cvs.ts";
import { addEntry, type Entry } from "../src/profile.ts";
import { proposeRoute, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { plain, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
export const KESTREL: NewApplication = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "in_progress",
};
export const JOB = {
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  description: "Kestrel Maps draws the delivery maps couriers read on their phones.",
  language: "en",
};
export const FIT = { strengths: ["Five years of map front ends"], gaps: ["No Vue 3"] };
/** A fit unlike FIT, which a refused second proposal must not keep. */
export const LATER_FIT = { strengths: ["Led a team of four"], gaps: ["No WebGL"] };
export const ROLE: Entry = {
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
export const KEPT_OUT: Entry = { ...ROLE, title: "Night courier", useInCvs: false };
export const cvOf = (name: string, entryIds: readonly number[]): Cv => ({
  name,
  language: "en",
  title: "Frontend engineer",
  summary: "Frontend engineer who draws maps.",
  entryIds,
  template: "clean-classic",
});
export const REASONS = ["It leads with the map renderer, which this job owns", "It is in English"];
export const FORM = "https://apply.workable.example/kestrel-maps/j/frontend-maps";
export const HOST = "apply.workable.example";
export const BOARD = { kind: "board_only" as const, evidence: "Only a job board lists this role." };
export const ON_SITE = { kind: "employer_site" as const, url: FORM, evidence: "Its careers page." };

// 2026-12-03 at 09:30 UTC, then a minute at a time, so each saved time is known.
export const NOW = Date.UTC(2026, 11, 3, 9, 30);
export const MINUTE = 60_000;
export const iso = (at: number) => new Date(at).toISOString();
const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());
export const atTime = <A, E>(
  folder: string,
  at: number,
  effect: Effect.Effect<A, E, SqlClient.SqlClient>,
) => run(withClock(folder), TestClock.setTime(at).pipe(Effect.andThen(effect)));
export const failure = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), Effect.flip(effect));

/** An application whose job is recorded, a run of it, and two CVs, at NOW, routed when `routed`. */
export const recorded = async (folder: string, routed = true) => {
  const application = await atTime(folder, NOW, addApplication(KESTREL));
  await atTime(folder, NOW, recordJob(folder, application, JOB));
  const runId = await atTime(folder, NOW, startRun(application, "codex"));
  if (routed) await atTime(folder, NOW, proposeRoute(runId, BOARD));
  const role = await atTime(folder, NOW, addEntry(ROLE));
  const maps = await atTime(folder, NOW, addCv(cvOf("Maps", [role])));
  const support = await atTime(folder, NOW, addCv(cvOf("Support", [role])));
  return { application, runId, maps, support };
};

export const columns = (folder: string) =>
  run(
    storageLayer(folder),
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT status, cv_id AS cv FROM applications`);
    }),
  );

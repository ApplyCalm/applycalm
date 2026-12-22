// What the fill's tests share: an application whose tailored CV is approved, on a clock that
// stands still, so each saved time is known (Questions 14).
import assert from "node:assert/strict";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { addApplication, recordJob, type NewApplication } from "../src/applications.ts";
import { addCv } from "../src/cvs.ts";
import { chooseCv, dueTurn, proposeCv } from "../src/fit.ts";
import { addEntry, type Entry, type Profile, saveProfile } from "../src/profile.ts";
import { askSite, proposeRoute, type RouteProposal, runsOf, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { approveTailoring, keepTailoring } from "../src/tailor.ts";
import { plain, run } from "./folder.ts";
import { answerCard } from "./site-card.ts";

// Made-up data only (AGENTS.md, rule 8).
export const KESTREL: NewApplication = {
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
  language: "en",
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
const PROFILE: Profile = {
  fullName: "Rana Example",
  headline: null,
  notice: "One month",
  languages: ["English", "Arabic"],
  email: "rana@example.com",
  phone: "+44 20 7946 0000",
  location: "Leeds",
  links: ["https://rana.example.com"],
  workAuthorization: ["United Kingdom: settled status"],
  preferences: {},
};
const FORM = "https://apply.workable.example/kestrel-maps/j/frontend-maps";
export const HOST = "apply.workable.example";
export const ON_SITE = { kind: "employer_site" as const, url: FORM, evidence: "Its careers page." };
export const BOARD = { kind: "board_only" as const, evidence: "Only a job board lists this role." };

// 2026-12-03 at 14:00 UTC, then a minute at a time, so each saved time is known.
export const NOW = Date.UTC(2026, 11, 3, 14, 0);
export const MINUTE = 60_000;
export const iso = (at: number) => new Date(at).toISOString();
const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());
export const atTime = <A, E>(
  folder: string,
  at: number,
  effect: Effect.Effect<A, E, SqlClient.SqlClient>,
) => run(withClock(folder), TestClock.setTime(at).pipe(Effect.andThen(effect)));
export const inStore = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), effect);
export const failure = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), Effect.flip(effect));

/**
 * An application on `route`, its site confirmed if it has one, whose tailored CV is approved, and
 * which goes out in `language`.
 */
export const approved = async (folder: string, route: RouteProposal = ON_SITE, language = "en") => {
  const application = await atTime(folder, NOW, addApplication(KESTREL));
  await atTime(folder, NOW, recordJob(folder, application, JOB));
  const first = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, proposeRoute(first, route));
  if (route.url !== undefined) {
    const domain = new URL(route.url).hostname;
    await atTime(folder, NOW, askSite(first, domain));
    await atTime(folder, NOW, answerCard(application, { domain, confirmed: true }));
  }
  await atTime(folder, NOW, saveProfile(PROFILE));
  const role = await atTime(folder, NOW, addEntry(ROLE));
  const cv = await atTime(
    folder,
    NOW,
    addCv({
      name: "Maps",
      language: "en",
      title: "Frontend engineer",
      summary: "Frontend engineer who draws maps.",
      entryIds: [role],
      template: "clean-classic",
    }),
  );
  await atTime(
    folder,
    NOW,
    proposeCv(first, {
      cv,
      reasons: ["It shows the map work"],
      fit: { strengths: ["Five years of map front ends"], gaps: [] },
    }),
  );
  await atTime(folder, NOW, chooseCv(application, cv, language));
  const tailoring = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, keepTailoring(tailoring, []));
  assert.equal(await inStore(folder, dueTurn(application)), "none");
  await atTime(folder, NOW, approveTailoring(application, [], "resume.pdf"));
  return application;
};

/** The status of each application, the first first. */
export const status = (folder: string) =>
  inStore(
    folder,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT status FROM applications ORDER BY id`);
    }),
  );

/** The last `count` events of the application's latest run. */
export const lastEvents = async (folder: string, application: number, count: number) =>
  (await inStore(folder, runsOf(application))).at(-1)?.events.slice(-count);

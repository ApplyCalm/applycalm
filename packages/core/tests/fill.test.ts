// Filling the form (PRD, Journey B steps 6 and 8): after Approve CV the fill turn is due on the
// employer's site the person confirmed, its runs keep what ApplyCalm saw the agent fill, and a
// handoff gives the tab to the person. Claude chose these while the owner was away (Questions 14).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { addApplication, recordJob, type NewApplication } from "../src/applications.ts";
import { addCv } from "../src/cvs.ts";
import { handBack, handedOver, handOff, keepAttached, keepFilled } from "../src/fill.ts";
import { chooseCv, dueTurn, proposeCv } from "../src/fit.ts";
import { addEntry, type Entry, type Profile, saveProfile } from "../src/profile.ts";
import {
  answerSite,
  askSite,
  endRun,
  proposeRoute,
  RunEnded,
  runsOf,
  startRun,
} from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { approveTailoring, keepTailoring } from "../src/tailor.ts";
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
  fit: { strengths: ["Five years of map front ends"], gaps: [] },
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
const HOST = "apply.workable.example";
const ON_SITE = { kind: "employer_site" as const, url: FORM, evidence: "Its careers page." };
const BOARD = { kind: "board_only" as const, evidence: "Only a job board lists this role." };

// 2026-12-03 at 14:00 UTC, then a minute at a time, so each saved time is known.
const NOW = Date.UTC(2026, 11, 3, 14, 0);
const MINUTE = 60_000;
const iso = (at: number) => new Date(at).toISOString();
const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());
const atTime = <A, E>(
  folder: string,
  at: number,
  effect: Effect.Effect<A, E, SqlClient.SqlClient>,
) => run(withClock(folder), TestClock.setTime(at).pipe(Effect.andThen(effect)));
const inStore = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), effect);
const failure = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), Effect.flip(effect));

/** An application on `route`, its site confirmed if it has one, whose tailored CV is approved. */
const approved = async (folder: string, route: typeof ON_SITE | typeof BOARD = ON_SITE) => {
  const application = await atTime(folder, NOW, addApplication(KESTREL));
  await atTime(folder, NOW, recordJob(folder, application, JOB));
  const first = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, proposeRoute(first, route));
  if (route.kind === "employer_site") {
    await atTime(folder, NOW, askSite(first, HOST));
    await atTime(folder, NOW, answerSite(application, { domain: HOST, confirmed: true }));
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
  await atTime(folder, NOW, proposeCv(first, { cv, reasons: ["It shows the map work"] }));
  await atTime(folder, NOW, chooseCv(application, cv));
  const tailoring = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, keepTailoring(tailoring, []));
  assert.equal(await inStore(folder, dueTurn(application)), "none");
  await atTime(folder, NOW, approveTailoring(application, [], "resume.pdf"));
  return application;
};

const status = (folder: string) =>
  inStore(
    folder,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT status FROM applications`);
    }),
  );

const lastEvents = async (folder: string, application: number, count: number) =>
  (await inStore(folder, runsOf(application))).at(-1)?.events.slice(-count);

void test("after Approve CV on the site the person confirmed the fill turn is due, and on a job board none", () =>
  inFolder(async (folder) => {
    const onSite = await approved(folder);
    assert.equal(await inStore(folder, dueTurn(onSite)), "fill");
    const onBoard = await approved(folder, BOARD);
    assert.equal(await inStore(folder, dueTurn(onBoard)), "none");
  }));

void test("a fill turn keeps each field the agent filled, from the profile only when it matches a fact", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const fields = [
      { field: "Email", value: " RANA@example.com " },
      { field: "First name", value: "Rana" },
      { field: "Current company", value: "Lumen Atlas" },
      { field: "Why Kestrel Maps?", value: "I like maps that couriers can read at a glance." },
    ];
    for (const filled of fields) await atTime(folder, NOW + MINUTE, keepFilled(fill, filled));
    await atTime(folder, NOW + MINUTE, keepAttached(fill, { field: "Resume", file: "resume.pdf" }));
    const at = iso(NOW + MINUTE);
    assert.deepEqual(await lastEvents(folder, application, 5), [
      { kind: "filled", field: "Email", from: "profile", at },
      { kind: "filled", field: "First name", from: "profile", at },
      { kind: "filled", field: "Current company", from: "profile", at },
      { kind: "filled", field: "Why Kestrel Maps?", from: "other", at },
      { kind: "attached", field: "Resume", file: "resume.pdf", at },
    ]);
  }));

void test("a run that ended keeps no fill and no handoff", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, endRun(fill, "ended", { kind: "ended", reason: "byPerson" }));
    const late = [
      keepFilled(fill, { field: "Email", value: "rana@example.com" }),
      keepAttached(fill, { field: "Resume", file: "resume.pdf" }),
      handOff(fill, { reason: "ready_to_submit", message: "The form is filled." }),
    ];
    for (const effect of late) assert.ok((await failure(folder, effect)) instanceof RunEnded);
    assert.deepEqual(await lastEvents(folder, application, 1), [
      { kind: "ended", reason: "byPerson", at: iso(NOW) },
    ]);
  }));

void test("a handoff ready to submit makes the application ready, and no turn is due after it", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const ready = {
      reason: "ready_to_submit" as const,
      message: "Read the form, then press Submit.",
    };
    await atTime(folder, NOW + MINUTE, handOff(fill, ready));
    assert.deepEqual(await lastEvents(folder, application, 1), [
      { kind: "handoff", ...ready, at: iso(NOW + MINUTE) },
    ]);
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("a handoff for another reason waits on the person, and the fill turn is due again", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const next = {
      reason: "button_needs_human" as const,
      message: "Press Next to see the questions.",
    };
    await atTime(folder, NOW + MINUTE, handOff(fill, next));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("a run counts as handed over only once its agent handed the tab to the person", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, keepFilled(fill, { field: "Email", value: "rana@example.com" }));
    assert.equal(await inStore(folder, handedOver(fill)), false);
    const next = { reason: "button_needs_human" as const, message: "Press Next." };
    await atTime(folder, NOW + MINUTE, handOff(fill, next));
    assert.equal(await inStore(folder, handedOver(fill)), true);
  }));

void test("a fill turn the person took control of keeps why it ended, and the fill turn is due again", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const took = { kind: "ended" as const, reason: "tookControl" as const };
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended", took));
    assert.deepEqual(await lastEvents(folder, application, 1), [
      { ...took, at: iso(NOW + MINUTE) },
    ]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("Hand back after a handoff that waits on the person puts the application back in progress", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const next = { reason: "button_needs_human" as const, message: "Press Next." };
    await atTime(folder, NOW + MINUTE, handOff(fill, next));
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
    await inStore(folder, handBack(application));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("Hand back leaves a form ready to submit as ready", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const ready = { reason: "ready_to_submit" as const, message: "Read it, then submit." };
    await atTime(folder, NOW + MINUTE, handOff(fill, ready));
    await inStore(folder, handBack(application));
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
  }));

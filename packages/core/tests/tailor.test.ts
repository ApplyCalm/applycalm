// Tailoring the CV the person chose (ARCHITECTURE §7, step 3): the changes a tailoring turn kept
// wait on the person, who keeps some and approves. Claude chose these while the owner was away.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { addApplication, recordJob, type NewApplication } from "../src/applications.ts";
import { addCv, type Cv, EntryKeptOut } from "../src/cvs.ts";
import { chooseCv, dueTurn, proposeCv } from "../src/fit.ts";
import { addEntry, type Entry, updateEntry } from "../src/profile.ts";
import type { KeptPatch } from "../src/run-events.ts";
import { endRun, proposeRoute, runsOf, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import {
  approveTailoring,
  cvSkills,
  keepTailoring,
  NoCvChosen,
  NoSuchChange,
  NoTailoringWaiting,
  TailoringKept,
  tailoringOf,
  waitingTailoring,
} from "../src/tailor.ts";
import { moveApplication } from "../src/tracking.ts";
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
  language: "en",
};
const ROLE: Entry = {
  type: "role",
  org: "Lumen Atlas",
  title: "Frontend Engineer",
  startDate: "2021-03",
  endDate: null,
  bullets: ["Built the map renderer couriers use in 12 cities", "Cut the map's load time by half"],
  skills: ["TypeScript", "WebGL"],
  useInCvs: true,
  roleId: null,
};
const OTHER: Entry = {
  ...ROLE,
  org: "Corvid Studio",
  startDate: "2018-01",
  endDate: "2021-02",
  bullets: ["Built the booking flow for 30 dental clinics"],
  skills: ["TypeScript", "SQL"],
};
const KEPT_OUT: Entry = { ...ROLE, title: "Night courier", skills: ["Driving"], useInCvs: false };
const cvOf = (entryIds: readonly number[]): Cv => ({
  name: "Maps",
  language: "en",
  title: "Frontend engineer",
  summary: "Frontend engineer who draws maps.",
  entryIds,
  template: "clean-classic",
});
const BOARD = { kind: "board_only" as const, evidence: "Only a job board lists this role." };

// 2026-12-03 at 11:00 UTC, then a minute at a time, so each saved time is known.
const NOW = Date.UTC(2026, 11, 3, 11, 0);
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
const inStore = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), effect);

/** An application whose fit card proposed the Maps CV, and whose person has not chosen yet. */
const proposed = async (folder: string) => {
  const application = await atTime(folder, NOW, addApplication(KESTREL));
  await atTime(folder, NOW, recordJob(folder, application, JOB));
  const runId = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, proposeRoute(runId, BOARD));
  const role = await atTime(folder, NOW, addEntry(ROLE));
  const other = await atTime(folder, NOW, addEntry(OTHER));
  await atTime(folder, NOW, addEntry(KEPT_OUT));
  const cv = await atTime(folder, NOW, addCv(cvOf([role, other])));
  await atTime(
    folder,
    NOW,
    proposeCv(runId, {
      cv,
      reasons: ["It shows the map work"],
      fit: { strengths: ["Five years of map front ends"], gaps: [] },
    }),
  );
  return { application, runId, cv, role, other };
};

/** As `proposed`, with the person's Tailor and fill on that CV, and a tailoring run at work. */
const chosen = async (folder: string) => {
  const shown = await proposed(folder);
  await atTime(folder, NOW, chooseCv(shown.application, shown.cv, "en"));
  const tailoring = await atTime(folder, NOW, startRun(shown.application, "codex"));
  return { ...shown, tailoring };
};

const PATCHES = (role: number): readonly KeptPatch[] => [
  { kind: "replace_summary", text: "Frontend engineer who draws delivery maps.", cites: [role] },
  {
    kind: "rewrite_bullet",
    entry: role,
    bullet: 1,
    text: "Cut the map's load time from 4 s to 2 s",
    cites: [role],
    line: "Cut the map's load time by half",
    copies: 1,
  },
  {
    kind: "add_bullet",
    entry: role,
    before: 0,
    text: "Drew the delivery map 30 drivers use",
    cites: [role],
    line: "Built the map renderer couriers use in 12 cities",
    copies: 1,
  },
  // Each change holds the words of its line, and a line added last holds none (tailor.ts).
  {
    kind: "remove_bullet",
    entry: role,
    bullet: 0,
    cites: [role],
    line: "Built the map renderer couriers use in 12 cities",
  },
  { kind: "add_bullet", entry: role, before: 2, text: "Hired two", cites: [role], line: null },
  // One kept before changes held their words has none.
  { kind: "remove_bullet", entry: role, bullet: 1, cites: [role] },
];

const status = (folder: string) =>
  inStore(
    folder,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT status FROM applications`);
    }),
  );

void test("a CV prints its entries' skills, each once, in the CV's order", () => {
  assert.deepEqual(cvSkills([ROLE, OTHER, KEPT_OUT]), ["TypeScript", "WebGL", "SQL", "Driving"]);
});

void test("once the person chose a CV, tailoring is due until its changes are kept", () =>
  inFolder(async (folder) => {
    const { application, cv, role } = await proposed(folder);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await atTime(folder, NOW, chooseCv(application, cv, "en"));
    assert.equal(await inStore(folder, dueTurn(application)), "tailor");
    const tailoring = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, keepTailoring(tailoring, PATCHES(role)));
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await atTime(folder, NOW, approveTailoring(application, [0], "resume.pdf"));
    assert.equal(await inStore(folder, dueTurn(application)), "pack");
  }));

void test("tailoring changes the chosen CV as it prints, and cites only entries kept for CVs", () =>
  inFolder(async (folder) => {
    const { application, cv, role, other } = await chosen(folder);
    assert.deepEqual(await inStore(folder, tailoringOf(application)), {
      cv,
      tailorable: {
        summary: "Frontend engineer who draws maps.",
        skills: ["TypeScript", "WebGL", "SQL"],
        entries: [
          { id: role, bullets: ROLE.bullets },
          { id: other, bullets: OTHER.bullets },
        ],
      },
      citable: [role, other],
    });
  }));

void test("tailoring refuses a chosen CV that still lists an excluded entry", () =>
  inFolder(async (folder) => {
    const { application, other } = await chosen(folder);
    // A direct update reproduces a stale CV without removing the entry as My profile does.
    await inStore(folder, updateEntry(other, { ...OTHER, useInCvs: false }));
    const error = await failure(folder, tailoringOf(application));
    assert.ok(error instanceof EntryKeptOut);
    assert.equal(error.id, other);
  }));

void test("with no CV chosen there is nothing to tailor, and no change is kept", () =>
  inFolder(async (folder) => {
    const { application, runId, role } = await proposed(folder);
    assert.ok((await failure(folder, tailoringOf(application))) instanceof NoCvChosen);
    const early = await failure(folder, keepTailoring(runId, PATCHES(role)));
    assert.ok(early instanceof NoCvChosen);
    assert.equal(await inStore(folder, waitingTailoring(application)), undefined);
  }));

void test("the changes a tailoring turn kept wait on the person, even after the turn ended", () =>
  inFolder(async (folder) => {
    const { application, cv, role, tailoring } = await chosen(folder);
    await atTime(folder, NOW, endRun(tailoring, "failed", { kind: "ended", reason: "stopped" }));
    await atTime(folder, NOW + MINUTE, keepTailoring(tailoring, PATCHES(role)));
    const runs = await inStore(folder, runsOf(application));
    assert.deepEqual(runs.at(-1)?.events.at(-1), {
      kind: "tailor",
      cv,
      patches: PATCHES(role),
      at: iso(NOW + MINUTE),
    });
    assert.deepEqual(await inStore(folder, waitingTailoring(application)), {
      run: tailoring,
      cv,
      patches: PATCHES(role),
    });
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
  }));

void test("a job is tailored once: changes kept a second time are refused", () =>
  inFolder(async (folder) => {
    const { role, tailoring } = await chosen(folder);
    await atTime(folder, NOW, keepTailoring(tailoring, PATCHES(role)));
    const again = await failure(folder, keepTailoring(tailoring, []));
    assert.ok(again instanceof TailoringKept);
  }));

void test("the person's approval keeps the changes kept and the PDF, and the application goes on", () =>
  inFolder(async (folder) => {
    const { application, role, tailoring } = await chosen(folder);
    await atTime(folder, NOW, keepTailoring(tailoring, PATCHES(role)));
    await atTime(folder, NOW + MINUTE, approveTailoring(application, [1], "resume.pdf"));
    const runs = await inStore(folder, runsOf(application));
    assert.deepEqual(runs.at(-1)?.events.at(-1), {
      kind: "tailorApproved",
      kept: [1],
      file: "resume.pdf",
      at: iso(NOW + MINUTE),
    });
    assert.equal(await inStore(folder, waitingTailoring(application)), undefined);
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

void test("an approval with nothing waiting, or of a change that is not there, changes nothing", () =>
  inFolder(async (folder) => {
    const { application, role, tailoring } = await chosen(folder);
    const none = await failure(folder, approveTailoring(application, [], "resume.pdf"));
    assert.ok(none instanceof NoTailoringWaiting);
    await atTime(folder, NOW, keepTailoring(tailoring, PATCHES(role)));
    for (const kept of [[PATCHES(role).length], [-1], [0, 0]]) {
      const wrong = await failure(folder, approveTailoring(application, kept, "resume.pdf"));
      assert.ok(wrong instanceof NoSuchChange, JSON.stringify(kept));
    }
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    await atTime(folder, NOW, approveTailoring(application, [], "resume.pdf"));
    const twice = await failure(folder, approveTailoring(application, [], "resume.pdf"));
    assert.ok(twice instanceof NoTailoringWaiting);
  }));

void test("changes kept, and their approval, after the person moved the application out of work leave the move as it is", () =>
  inFolder(async (folder) => {
    const { application, role, tailoring } = await chosen(folder);
    await atTime(folder, NOW, moveApplication(application, "archived"));
    await atTime(folder, NOW + MINUTE, keepTailoring(tailoring, PATCHES(role)));
    assert.deepEqual(await status(folder), [{ status: "archived" }]);
    assert.notEqual(await inStore(folder, waitingTailoring(application)), undefined);
    await atTime(folder, NOW + MINUTE, approveTailoring(application, [1], "resume.pdf"));
    assert.deepEqual(await status(folder), [{ status: "archived" }]);
    assert.equal(await inStore(folder, waitingTailoring(application)), undefined);
  }));

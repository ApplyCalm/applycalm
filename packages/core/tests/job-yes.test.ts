// The one yes to a job of a list, which chooses its CV before the whole posting is read
// (ARCHITECTURE §6.6 and §7, step 2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication, recordJob } from "../src/applications.ts";
import { addCv, CvNotFound } from "../src/cvs.ts";
import { deleteApplication } from "../src/delete.ts";
import { chooseCv, dueTurn, FitAnswered, proposeCv } from "../src/fit.ts";
import { addedByYes, goingOn, type JobYes, takeGoOn, yesOf } from "../src/job-yes.ts";
import { addEntry, updateEntry } from "../src/profile.ts";
import { removeCv } from "../src/remove-cv.ts";
import { endRun, proposeRoute, runsOf, startRun } from "../src/runs.ts";
import {
  atTime,
  BOARD,
  columns,
  cvOf,
  failure,
  FIT,
  iso,
  JOB,
  KESTREL,
  NOW,
  REASONS,
  ROLE,
} from "./fit-job.ts";
import { inFolder } from "./folder.ts";
import { join } from "node:path";

/** Two CVs, and an application a yes to the first started, whose run may propose a CV. */
async function chosen(folder: string, given: Partial<JobYes> = {}) {
  const role = await atTime(folder, NOW, addEntry(ROLE));
  const maps = await atTime(folder, NOW, addCv(cvOf("Maps", [role])));
  const support = await atTime(folder, NOW, addCv(cvOf("Support", [role])));
  const yes: JobYes = { cv: maps, adjust: true, gap: "No Vue 3", goOn: false, ...given };
  const application = await atTime(folder, NOW, addedByYes(yes, addApplication(KESTREL)));
  await atTime(folder, NOW, recordJob(folder, application, JOB));
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, proposeRoute(run, BOARD));
  return { application, run, maps, support, role };
}
const proposes = (folder: string, run: number, cv: number, newGap?: string) =>
  atTime(
    folder,
    NOW,
    proposeCv(run, { cv, reasons: REASONS, fit: FIT, ...(newGap === undefined ? {} : { newGap }) }),
  );
/** What the CV card's events say after the CV and the reasons. */
const cardOf = async (folder: string, application: number) => {
  const runs = await atTime(folder, NOW, runsOf(application));
  return runs
    .flatMap(({ events }) => events)
    .filter(({ kind }) => kind === "fit" || kind === "cvChoice");
};
const fitOn = (cv: number) => ({ kind: "fit", cv, reasons: REASONS, at: iso(NOW) });

for (const ahead of ["adjust", "asIs"] as const)
  void test(`the CV of the yes answers the card, for the agent to use it so: ${ahead}`, () =>
    inFolder(async (folder) => {
      const { application, run, maps, support } = await chosen(folder, {
        adjust: ahead === "adjust",
      });
      // The agent may think another fits better. The person's own word stands.
      await proposes(folder, run, support);
      assert.deepEqual(await cardOf(folder, application), [
        fitOn(support),
        { kind: "cvChoice", cv: maps, ahead, at: iso(NOW) },
      ]);
      assert.deepEqual(await columns(folder), [{ status: "in_progress", cv: maps }]);
      assert.equal(await atTime(folder, NOW, dueTurn(application)), "tailor");
      const late = await failure(folder, proposeCv(run, { cv: maps, reasons: REASONS, fit: FIT }));
      assert.ok(late instanceof FitAnswered);
    }));

void test("the card asks again for a gap the list did not name, and the person answers it", () =>
  inFolder(async (folder) => {
    const { application, run, maps } = await chosen(folder);
    await proposes(folder, run, maps, "Asks for a driving licence");
    const again = { why: "gap", gap: "Asks for a driving licence" };
    assert.deepEqual(await cardOf(folder, application), [{ ...fitOn(maps), again }]);
    assert.deepEqual(await columns(folder), [{ status: "needs_you", cv: null }]);
    await atTime(folder, NOW, chooseCv(application, maps, "en"));
    assert.deepEqual(await columns(folder), [{ status: "in_progress", cv: maps }]);
  }));

void test("the card asks again once the CV changed or is gone since the yes", () =>
  inFolder(async (folder) => {
    const { application, run, maps, support, role } = await chosen(folder);
    await atTime(folder, NOW, updateEntry(role, { ...ROLE, bullets: ["Drew maps by hand"] }));
    await proposes(folder, run, maps);
    assert.deepEqual(await cardOf(folder, application), [
      { ...fitOn(maps), again: { why: "changed" } },
    ]);
    const other = { cv: maps, adjust: true, gap: null, goOn: false };
    const next = { ...KESTREL, sourceUrl: "https://jobs.example.com/next" };
    const second = await atTime(folder, NOW, addedByYes(other, addApplication(next)));
    await atTime(folder, NOW, recordJob(folder, second, JOB));
    const later = await atTime(folder, NOW, startRun(second, "codex"));
    await atTime(folder, NOW, proposeRoute(later, BOARD));
    await atTime(folder, NOW, removeCv(maps));
    await proposes(folder, later, support);
    assert.deepEqual(await cardOf(folder, second), [{ ...fitOn(support), again: { why: "gone" } }]);
  }));

void test("a yes to a CV that is not there makes no application", () =>
  inFolder(async (folder) => {
    const yes = { cv: 9, adjust: true, gap: null, goOn: true };
    const refused = await failure(folder, addedByYes(yes, addApplication(KESTREL)));
    assert.ok(refused instanceof CvNotFound);
    const left = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql`SELECT id FROM applications`;
    });
    assert.deepEqual(await atTime(folder, NOW, left), []);
  }));

void test("a yes that covers the limit is taken once for each run that ends at one", () =>
  inFolder(async (folder) => {
    const { application, run } = await chosen(folder, { goOn: true });
    const take = () => atTime(folder, NOW, takeGoOn(application));
    const limited = (id: number) =>
      atTime(folder, NOW, endRun(id, "failed", { kind: "ended", reason: "usageLimit" }));
    assert.deepEqual(await atTime(folder, NOW, goingOn), [application]);
    assert.equal(await take(), undefined);
    await limited(run);
    assert.equal(await take(), run);
    assert.equal(await take(), undefined);
    const next = await atTime(folder, NOW, startRun(application, "codex"));
    await limited(next);
    assert.equal(await take(), next);
  }));

void test("without that yes nothing goes on, and a delete takes the yes with it", () =>
  inFolder(async (folder) => {
    const { application, run } = await chosen(folder);
    const end = { kind: "ended", reason: "usageLimit" } as const;
    await atTime(folder, NOW, endRun(run, "failed", end));
    assert.equal(await atTime(folder, NOW, takeGoOn(application)), undefined);
    assert.deepEqual(await atTime(folder, NOW, goingOn), []);
    await atTime(folder, NOW, deleteApplication(folder, application, join(folder, "aside")));
    assert.equal(await atTime(folder, NOW, yesOf(application)), undefined);
  }));

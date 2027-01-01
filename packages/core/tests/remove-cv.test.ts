// Removing a CV: it goes from the person's CVs, and the applications that used it keep it.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication } from "../src/applications.ts";
import { addCv, CvNotFound, everyCv, listCvs } from "../src/cvs.ts";
import { deleteApplication } from "../src/delete.ts";
import { chooseCv, cvsForAgent, dueTurn, proposeCv } from "../src/fit.ts";
import { changeEntry } from "../src/keep-out.ts";
import { removeEntry } from "../src/remove.ts";
import { removeCv } from "../src/remove-cv.ts";
import { tailoringOf } from "../src/tailor.ts";
import { keptRecord } from "../src/tracking.ts";
import { approved } from "./filling.ts";
import { atTime, columns, failure, FIT, MINUTE, NOW, REASONS, recorded, ROLE } from "./fit-job.ts";
import { inFolder } from "./folder.ts";

const later = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  atTime(folder, NOW + MINUTE, effect);
const names = (folder: string) =>
  later(
    folder,
    Effect.all({ saved: listCvs, every: everyCv }).pipe(
      Effect.map(({ saved, every }) => ({
        saved: saved.map((cv) => cv.name),
        every: every.map((cv) => cv.name).toSorted(),
      })),
    ),
  );

void test("a CV no application used is deleted, with all it said", () =>
  inFolder(async (folder) => {
    const { support } = await recorded(folder);
    await later(folder, removeCv(support));
    assert.deepEqual(await names(folder), { saved: ["Maps"], every: ["Maps"] });
    assert.deepEqual(await failure(folder, removeCv(support)), new CvNotFound({ id: support }));
  }));

void test("a CV added after one was deleted never takes its number, so a fit turn cannot propose it by mistake", () =>
  inFolder(async (folder) => {
    const { runId, maps, support } = await recorded(folder);
    const last = Math.max(maps, support);
    const [cv] = (await later(folder, listCvs)).filter(({ id }) => id === last);
    assert.ok(cv !== undefined);
    await later(folder, removeCv(last));
    const added = await later(folder, addCv(cv));
    assert.equal(added, last + 1);
    const proposing = proposeCv(runId, { cv: last, reasons: REASONS, fit: FIT });
    assert.deepEqual(await failure(folder, proposing), new CvNotFound({ id: last }));
    // The highest number stays used once an earlier CV is deleted after it.
    await later(folder, removeCv(added));
    await later(folder, removeCv(Math.min(maps, support)));
    assert.equal(await later(folder, addCv(cv)), last + 2);
  }));

void test("a CV an application goes out with leaves the person's CVs, and tailoring still reads it", () =>
  inFolder(async (folder) => {
    const { application, runId, maps, support } = await recorded(folder);
    await later(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await later(folder, chooseCv(application, maps, "en"));
    await later(folder, removeCv(maps));
    assert.deepEqual(await names(folder), { saved: ["Support"], every: ["Maps", "Support"] });
    assert.deepEqual(
      (await later(folder, cvsForAgent)).map((cv) => cv.id),
      [support],
    );
    assert.deepEqual(await columns(folder), [{ status: "in_progress", cv: maps }]);
    assert.equal(await later(folder, dueTurn(application)), "tailor");
    assert.equal((await later(folder, tailoringOf(application))).cv, maps);
    // Removed once already, so there is nothing more to remove.
    assert.deepEqual(await failure(folder, removeCv(maps)), new CvNotFound({ id: maps }));
  }));

void test("a removed CV is no longer proposed or chosen, and the card takes another", () =>
  inFolder(async (folder) => {
    const { application, runId, maps, support } = await recorded(folder);
    await later(folder, removeCv(support));
    const proposing = proposeCv(runId, { cv: support, reasons: REASONS, fit: FIT });
    assert.deepEqual(await failure(folder, proposing), new CvNotFound({ id: support }));
    await later(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await later(folder, removeCv(maps));
    assert.deepEqual(
      await failure(folder, chooseCv(application, maps, "en")),
      new CvNotFound({ id: maps }),
    );
    // The card's proposal names it, so its name is still there to show.
    assert.deepEqual(await names(folder), { saved: [], every: ["Maps"] });
  }));

void test("the record of an application keeps the name and the file of the CV it sent", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const before = (await later(folder, keptRecord(folder, application))).cv;
    assert.ok(before !== null);
    await later(folder, removeCv(before.id));
    assert.deepEqual((await later(folder, keptRecord(folder, application))).cv, before);
  }));

void test("a removed CV goes with the last application that names it", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    const other = await later(
      folder,
      addApplication({
        company: "Rihla Maps",
        roleTitle: "Editor",
        location: null,
        sourceUrl: "https://jobs.example.com/2",
        status: "needs_you",
      }),
    );
    await later(
      folder,
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`UPDATE applications SET cv_id = ${maps} WHERE id = ${other}`;
      }),
    );
    await later(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await later(folder, chooseCv(application, maps, "en"));
    await later(folder, removeCv(maps));
    const deleteOne = (id: number) =>
      later(folder, deleteApplication(folder, id, join(folder, "aside", String(id))));
    await deleteOne(application);
    assert.deepEqual(await names(folder), { saved: ["Support"], every: ["Maps", "Support"] });
    await deleteOne(other);
    assert.deepEqual(await names(folder), { saved: ["Support"], every: ["Support"] });
    // Its number stays used, as when the person's own removal deletes it.
    const [cv] = await later(folder, listCvs);
    assert.ok(cv !== undefined);
    assert.ok((await later(folder, addCv(cv))) > Math.max(maps, cv.id));
  }));

/** A CV an application goes out with, which the person removed, beside one they have. */
const removedInUse = async (folder: string) => {
  const { application, runId, maps, support } = await recorded(folder);
  await later(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
  await later(folder, chooseCv(application, maps, "en"));
  await later(folder, removeCv(maps));
  const shown = async () => {
    const entries = new Map((await later(folder, everyCv)).map((cv) => [cv.id, cv.entryIds]));
    return [entries.get(maps), entries.get(support)];
  };
  const entry = (await shown())[0]?.[0] ?? assert.fail();
  assert.deepEqual(await shown(), [[entry], [entry]]);
  return { entry, shown, support };
};

void test("a removed CV still in use loses an entry the person keeps out, unnamed", () =>
  inFolder(async (folder) => {
    const { entry, shown, support } = await removedInUse(folder);
    await later(
      folder,
      changeEntry(entry, { ...ROLE, useInCvs: false }, [{ id: support, name: "Support" }]),
    );
    assert.deepEqual(await shown(), [[], []]);
  }));

void test("a removed CV still in use loses an entry the person removes", () =>
  inFolder(async (folder) => {
    const { entry, shown } = await removedInUse(folder);
    await later(folder, removeEntry(entry));
    assert.deepEqual(await shown(), [[], []]);
  }));

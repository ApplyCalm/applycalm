// Removing a CV: it goes from the person's CVs, and the applications that used it keep it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { CvNotFound, everyCv, listCvs } from "../src/cvs.ts";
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

void test("a removed CV still in use loses an entry the person removes or keeps out, unnamed", () =>
  inFolder(async (folder) => {
    const { application, runId, maps, support } = await recorded(folder);
    await later(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await later(folder, chooseCv(application, maps, "en"));
    await later(folder, removeCv(maps));
    const entry = (await later(folder, everyCv))[0]?.entryIds[0] ?? assert.fail();
    await later(folder, changeEntry(entry, { ...ROLE, useInCvs: false }, [support]));
    const shown = async () => (await later(folder, everyCv)).map((cv) => cv.entryIds);
    assert.deepEqual(await shown(), [[], []]);
    await later(folder, removeEntry(entry));
    assert.deepEqual(await shown(), [[], []]);
  }));

import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import {
  addCv,
  type Cv,
  CvNotFound,
  EntryKeptOut,
  EntryTwice,
  listCvs,
  updateCv,
} from "../src/cvs.ts";
import { addEntry, type Entry, EntryNotFound } from "../src/profile.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROLE: Entry = {
  type: "role",
  org: "Orchard Lane",
  title: "Support Engineer",
  startDate: "2023-04",
  endDate: null,
  bullets: ["Answered 40 tickets a week about the billing page"],
  skills: ["SQL", "Zendesk"],
  useInCvs: true,
  roleId: null,
};
const STUDY: Entry = { ...ROLE, type: "education", org: "Example University", title: "BSc" };

const cvOf = (entryIds: readonly number[]): Cv => ({
  name: "Support, English",
  language: "en",
  title: "Support engineer",
  summary: "Support engineer who writes the help pages.",
  entryIds,
  template: "clean-classic",
});

const edit = (entryIds: readonly number[]) => ({ ...cvOf(entryIds), skillOrder: [] });

// 2026-12-02 at 09:30 UTC, then an hour later, so each saved time is known.
const NOW = Date.UTC(2026, 11, 2, 9, 30);
const atTime = <A, E, R>(at: number, effect: Effect.Effect<A, E, R>) =>
  TestClock.setTime(at).pipe(Effect.andThen(effect));
const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());

const twoEntries = (folder: string) =>
  run(storageLayer(folder), Effect.all([addEntry(ROLE), addEntry(STUDY)]));

void test("a CV keeps the entries it shows in its own order, and has not been used yet", () =>
  inFolder(async (folder) => {
    const [role, study] = await twoEntries(folder);
    const cv = cvOf([study, role]);
    const id = await run(withClock(folder), atTime(NOW, addCv(cv)));
    assert.deepEqual(await run(storageLayer(folder), listCvs), [
      { id, ...cv, skillOrder: [], lastUsedAt: null, updatedAt: "2026-12-02T09:30:00.000Z" },
    ]);
  }));

void test("a CV that names an entry the profile does not have is refused, and not kept", () =>
  inFolder(async (folder) => {
    const [role] = await twoEntries(folder);
    const refused = await run(storageLayer(folder), Effect.flip(addCv(cvOf([role, role + 100]))));
    assert.deepEqual(refused, new EntryNotFound({ id: role + 100 }));
    assert.deepEqual(await run(storageLayer(folder), listCvs), []);
  }));

void test("a CV that shows an entry kept out of CVs, or one entry twice, is refused", () =>
  inFolder(async (folder) => {
    const [role, study] = await twoEntries(folder);
    const night = await run(
      storageLayer(folder),
      addEntry({ ...ROLE, title: "Night courier", useInCvs: false }),
    );
    const [keptOut, twice] = await run(
      storageLayer(folder),
      Effect.all([
        Effect.flip(addCv(cvOf([role, night]))),
        Effect.flip(addCv(cvOf([role, study, role]))),
      ]),
    );
    assert.deepEqual(keptOut, new EntryKeptOut({ id: night }));
    assert.deepEqual(twice, new EntryTwice({ id: role }));
    assert.deepEqual(await run(storageLayer(folder), listCvs), []);
  }));

void test("editing a CV to show an entry kept out of CVs, or one entry twice, fails", () =>
  inFolder(async (folder) => {
    const [role] = await twoEntries(folder);
    const night = await run(
      storageLayer(folder),
      addEntry({ ...ROLE, title: "Night courier", useInCvs: false }),
    );
    const id = await run(storageLayer(folder), addCv(cvOf([role])));
    const [keptOut, twice] = await run(
      storageLayer(folder),
      Effect.all([
        Effect.flip(updateCv(id, edit([night, role]))),
        Effect.flip(updateCv(id, edit([role, role]))),
      ]),
    );
    assert.deepEqual(keptOut, new EntryKeptOut({ id: night }));
    assert.deepEqual(twice, new EntryTwice({ id: role }));
    const [kept] = await run(storageLayer(folder), listCvs);
    assert.deepEqual(kept?.entryIds, [role]);
  }));

void test("editing a CV changes it in place, with its time", () =>
  inFolder(async (folder) => {
    const [role, study] = await twoEntries(folder);
    const id = await run(withClock(folder), atTime(NOW, addCv(cvOf([role]))));
    const edited = { ...edit([role, study]), summary: "Support engineer and writer." };
    await run(withClock(folder), atTime(NOW + 3_600_000, updateCv(id, edited)));
    assert.deepEqual(await run(storageLayer(folder), listCvs), [
      { id, ...edited, lastUsedAt: null, updatedAt: "2026-12-02T10:30:00.000Z" },
    ]);
  }));

void test("a new CV has no order of its own for its skills, and an edit gives it one", () =>
  inFolder(async (folder) => {
    const [role] = await twoEntries(folder);
    const store = storageLayer(folder);
    const id = await run(store, addCv(cvOf([role])));
    const added = await run(store, listCvs);
    await run(store, updateCv(id, { ...cvOf([role]), skillOrder: ["Zendesk", "SQL"] }));
    const edited = await run(store, listCvs);
    assert.deepEqual(
      [added, edited].map((cvs) => cvs.map((cv) => cv.skillOrder)),
      [[[]], [["Zendesk", "SQL"]]],
    );
  }));

void test("editing a CV that is not there, or with an entry that is not, fails", () =>
  inFolder(async (folder) => {
    const [role] = await twoEntries(folder);
    const id = await run(storageLayer(folder), addCv(cvOf([role])));
    const [missing, unknown] = await run(
      storageLayer(folder),
      Effect.all([
        Effect.flip(updateCv(id + 1, edit([role]))),
        Effect.flip(updateCv(id, edit([role + 100]))),
      ]),
    );
    assert.deepEqual(missing, new CvNotFound({ id: id + 1 }));
    assert.deepEqual(unknown, new EntryNotFound({ id: role + 100 }));
    const [kept] = await run(storageLayer(folder), listCvs);
    assert.deepEqual(kept?.entryIds, [role]);
  }));

void test("CVs list the last used first, then those never used, the last changed first", () =>
  inFolder(async (folder) => {
    const [role] = await twoEntries(folder);
    const add = (name: string, at: number) =>
      run(withClock(folder), atTime(at, addCv({ ...cvOf([role]), name })));
    const old = await add("Old", NOW);
    const fresh = await add("Fresh", NOW + 1000);
    const used = await add("Used", NOW - 1000);
    const markUsed = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE cvs SET last_used_at = ${"2026-12-01T08:00:00.000Z"} WHERE id = ${used}`;
    });
    await run(storageLayer(folder), markUsed);
    const listed = await run(storageLayer(folder), listCvs);
    assert.deepEqual(
      listed.map((cv) => cv.id),
      [used, fresh, old],
    );
  }));

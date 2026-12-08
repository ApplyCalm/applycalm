import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addCv, type Cv, listCvs } from "../src/cvs.ts";
import { changeEntry, CvsNotNamed } from "../src/keep-out.ts";
import { addEntry, type Entry, EntryNotFound, listEntries } from "../src/profile.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROLE: Entry = {
  type: "role",
  org: "Orchard Lane",
  title: "Support engineer",
  startDate: "2023-04",
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
};
const pagesOf = (roleId: number): Entry => ({
  ...ROLE,
  type: "project",
  title: "Help pages",
  startDate: null,
  roleId,
});

const cvOf = (name: string, entryIds: readonly number[]): Cv => ({
  name,
  language: "en",
  title: "Support engineer",
  summary: "",
  entryIds,
  template: "clean-classic",
});

/** A job with an entry, and three CVs: two show the entry, one only the job. */
const profile = Effect.gen(function* () {
  const role = yield* addEntry(ROLE);
  const pages = yield* addEntry(pagesOf(role));
  const support = yield* addCv(cvOf("Support", [role, pages]));
  const writing = yield* addCv(cvOf("Writing", [pages]));
  const short = yield* addCv(cvOf("Short", [role]));
  return { role, pages, support, writing, short };
});

const left = Effect.gen(function* () {
  const entries = yield* listEntries;
  const cvs = yield* listCvs;
  return {
    entries: entries.map(({ title, useInCvs }) => [title, useInCvs]),
    cvs: Object.fromEntries(cvs.map((cv) => [cv.name, cv.entryIds])),
  };
});

void test("an entry kept out of CVs leaves each CV that shows it, when those CVs are the ones named", () =>
  inFolder(async (folder) => {
    const ids = await run(storageLayer(folder), profile);
    const keptOut = { ...pagesOf(ids.role), useInCvs: false };
    await run(storageLayer(folder), changeEntry(ids.pages, keptOut, [ids.writing, ids.support]));
    assert.deepEqual(await run(storageLayer(folder), left), {
      entries: [
        ["Support engineer", true],
        ["Help pages", false],
      ],
      cvs: { Support: [ids.role], Writing: [], Short: [ids.role] },
    });
  }));

void test("an entry is not kept out while the CVs named are not the ones that show it", () =>
  inFolder(async (folder) => {
    const ids = await run(storageLayer(folder), profile);
    const before = await run(storageLayer(folder), left);
    const keptOut = { ...pagesOf(ids.role), title: "Help centre", useInCvs: false };
    const showing = [ids.support, ids.writing];
    for (const named of [[], [ids.support], [...showing, ids.short]]) {
      const failed = await run(
        storageLayer(folder),
        Effect.flip(changeEntry(ids.pages, keptOut, named)),
      );
      assert.ok(failed instanceof CvsNotNamed);
      assert.deepEqual(
        failed.showing.toSorted((one, other) => one - other),
        showing,
      );
    }
    assert.deepEqual(await run(storageLayer(folder), left), before);
  }));

void test("a change that leaves an entry in CVs changes no CV", () =>
  inFolder(async (folder) => {
    const ids = await run(storageLayer(folder), profile);
    const renamed = { ...pagesOf(ids.role), title: "Help centre" };
    await run(storageLayer(folder), changeEntry(ids.pages, renamed, []));
    assert.deepEqual(await run(storageLayer(folder), left), {
      entries: [
        ["Support engineer", true],
        ["Help centre", true],
      ],
      cvs: { Support: [ids.role, ids.pages], Writing: [ids.pages], Short: [ids.role] },
    });
  }));

void test("a change to an entry the profile does not hold fails, and changes no CV", () =>
  inFolder(async (folder) => {
    const ids = await run(storageLayer(folder), profile);
    const before = await run(storageLayer(folder), left);
    const missing = ids.pages + 100;
    const keptOut = { ...pagesOf(ids.role), useInCvs: false };
    const failed = await run(storageLayer(folder), Effect.flip(changeEntry(missing, keptOut, [])));
    assert.deepEqual(failed, new EntryNotFound({ id: missing }));
    assert.deepEqual(await run(storageLayer(folder), left), before);
  }));

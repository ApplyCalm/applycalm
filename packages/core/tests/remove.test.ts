import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addCv, type Cv, listCvs, updateCv } from "../src/cvs.ts";
import { addEntry, type Entry, EntryNotFound, listEntries, updateEntry } from "../src/profile.ts";
import { removeEntry } from "../src/remove.ts";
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
const STUDY: Entry = { ...ROLE, type: "education", org: "Example University", title: "BSc" };
const project = (roleId: number, title: string): Entry => ({
  ...ROLE,
  type: "project",
  title,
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

/** A job with two entries, a study, and two CVs: one shows all of them, one only the study. */
const profile = Effect.gen(function* () {
  const role = yield* addEntry(ROLE);
  const pages = yield* addEntry(project(role, "Help pages"));
  const refunds = yield* addEntry(project(role, "Refund tickets"));
  const study = yield* addEntry(STUDY);
  yield* addCv(cvOf("Support", [role, pages, study, refunds]));
  yield* addCv(cvOf("Study", [study]));
  return { role, pages, refunds, study };
});

const left = Effect.gen(function* () {
  const entries = yield* listEntries;
  const cvs = yield* listCvs;
  return {
    entries: entries.map((entry) => entry.title).toSorted(),
    cvs: Object.fromEntries(cvs.map((cv) => [cv.name, cv.entryIds])),
  };
});

void test("removing an entry takes it out of each CV that shows it, and keeps the rest in order", () =>
  inFolder(async (folder) => {
    const ids = await run(storageLayer(folder), profile);
    await run(storageLayer(folder), removeEntry(ids.pages));
    assert.deepEqual(await run(storageLayer(folder), left), {
      entries: ["BSc", "Refund tickets", "Support engineer"],
      cvs: { Support: [ids.role, ids.study, ids.refunds], Study: [ids.study] },
    });
  }));

void test("removing a job removes the entries saved under it, from the profile and every CV", () =>
  inFolder(async (folder) => {
    const ids = await run(storageLayer(folder), profile);
    await run(storageLayer(folder), removeEntry(ids.role));
    assert.deepEqual(await run(storageLayer(folder), left), {
      entries: ["BSc"],
      cvs: { Support: [ids.study], Study: [ids.study] },
    });
  }));

void test(
  "removing an entry keeps the order of as many skills as a CV may hold",
  { timeout: 30_000 },
  () =>
    inFolder(async (folder) => {
      const store = storageLayer(folder);
      const ids = await run(store, profile);
      const skills = Array.from({ length: 100_000 }, (_, at) => `Skill ${String(at)}`);
      await run(store, updateEntry(ids.role, { ...ROLE, skills }));
      const id = (await run(store, listCvs)).find((cv) => cv.name === "Support")?.id ?? 0;
      const order = skills.toReversed();
      const showing = cvOf("Support", [ids.role, ids.pages]);
      await run(store, updateCv(id, { ...showing, skillOrder: ["Welding", ...order] }));
      await run(store, removeEntry(ids.pages));
      const kept = (await run(store, listCvs)).find((cv) => cv.id === id);
      assert.deepEqual(kept?.skillOrder, order);
    }),
);

void test("removing an entry leaves the person's order of the skills a CV still has, and none of its own", () =>
  inFolder(async (folder) => {
    const store = storageLayer(folder);
    const ids = await run(store, profile);
    await run(store, updateEntry(ids.role, { ...ROLE, skills: ["SQL", "Zendesk"] }));
    const pages = { ...project(ids.role, "Help pages"), skills: ["Welding", "SQL"] };
    await run(store, updateEntry(ids.pages, pages));
    const id = (await run(store, listCvs)).find((cv) => cv.name === "Support")?.id ?? 0;
    const order = ["Zendesk", "Welding", "SQL"];
    const showing = cvOf("Support", [ids.role, ids.pages]);
    await run(store, updateCv(id, { ...showing, skillOrder: order }));
    await run(store, removeEntry(ids.pages));
    const kept = (await run(store, listCvs)).find((cv) => cv.id === id);
    assert.deepEqual([kept?.entryIds, kept?.skillOrder], [[ids.role], ["Zendesk", "SQL"]]);
  }));

void test("removing an entry the profile does not hold fails and changes nothing", () =>
  inFolder(async (folder) => {
    const ids = await run(storageLayer(folder), profile);
    const before = await run(storageLayer(folder), left);
    const missing = ids.study + 100;
    const failed = await run(storageLayer(folder), Effect.flip(removeEntry(missing)));
    assert.deepEqual(failed, new EntryNotFound({ id: missing }));
    assert.deepEqual(await run(storageLayer(folder), left), before);
  }));

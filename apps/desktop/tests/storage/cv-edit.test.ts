// A saved CV read into its form and saved from it, on the workspace's own file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addCv, CvNotFound, EntryKeptOut, listCvs } from "@applycalm/core/cvs";
import { addEntry, type Entry } from "@applycalm/core/profile";
import { Effect } from "effect";
import { cvToEdit, saveCvEdit } from "../../src/main/cv-edit.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import type { CvEditInput } from "../../src/shared/cvs.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROLE: Entry = {
  type: "role",
  org: "Sample Geo",
  title: "Cartographer",
  startDate: "2021",
  endDate: null,
  bullets: ["Drew train routes."],
  skills: ["QGIS", "SQL"],
  useInCvs: true,
  roleId: null,
};
const STUDY: Entry = { ...ROLE, type: "education", title: "BSc Geography", skills: ["Statistics"] };
const NIGHTS: Entry = { ...ROLE, title: "Night courier", skills: ["Driving"], useInCvs: false };
const CV = {
  name: "Maps",
  language: "en",
  title: "Cartographer",
  summary: "Draws maps.",
  template: "clean-classic",
};

/** A workspace with a CV of the job alone, and what its form reads once `change` is saved over it. */
async function withCv() {
  const workspace = openWorkspace(testFolder("cv-edit"));
  const add = Effect.all([addEntry(ROLE), addEntry(STUDY), addEntry(NIGHTS)]);
  const [role, study, nights] = await workspace(add);
  const cv = await workspace(addCv({ ...CV, entryIds: [role] }));
  const { choices: _choices, ...form } = (await workspace(cvToEdit(String(cv)))) ?? assert.fail();
  const save = (change: Partial<CvEditInput>) => workspace(saveCvEdit({ ...form, ...change }));
  return { workspace, cv, role: String(role), study: String(study), nights: String(nights), save };
}

void test("a CV's form holds what the CV says, and every entry a CV may show", async () => {
  const { workspace, cv, role, study } = await withCv();
  assert.deepEqual(await workspace(cvToEdit(String(cv))), {
    id: String(cv),
    name: "Maps",
    language: "en",
    title: "Cartographer",
    summary: "Draws maps.",
    entries: [role],
    skillOrder: [],
    choices: [
      { id: role, name: "Cartographer", org: "Sample Geo", skills: ["QGIS", "SQL"] },
      { id: study, name: "BSc Geography", org: "Sample Geo", skills: ["Statistics"] },
    ],
  });
  assert.equal(await workspace(cvToEdit(String(cv + 1))), null);
});

void test("a save changes the CV's words, language, entries and the order of its skills", async () => {
  const { workspace, cv, role, study, save } = await withCv();
  await save({
    name: " Teaching ",
    language: "ar",
    title: "Teacher",
    summary: "Teaches maps.",
    entries: [study, role],
    skillOrder: ["SQL", "Statistics", "QGIS"],
  });
  const [saved] = await workspace(listCvs);
  assert.deepEqual(
    { ...saved, updatedAt: "" },
    {
      id: cv,
      name: "Teaching",
      language: "ar",
      title: "Teacher",
      summary: "Teaches maps.",
      entryIds: [Number(study), Number(role)],
      skillOrder: ["SQL", "Statistics", "QGIS"],
      template: "clean-classic",
      lastUsedAt: null,
      updatedAt: "",
    },
  );
});

void test("skills left in their entries' order go on following the entries", async () => {
  const { workspace, role, study, save } = await withCv();
  await save({ entries: [study, role], skillOrder: ["SQL", "QGIS", "Statistics"] });
  assert.deepEqual((await workspace(listCvs))[0]?.skillOrder, ["SQL", "QGIS", "Statistics"]);
  await save({ entries: [study, role], skillOrder: ["Statistics", "QGIS", "SQL"] });
  assert.deepEqual((await workspace(listCvs))[0]?.skillOrder, []);
});

void test("a skill none of the CV's entries names is not kept", async () => {
  const { workspace, save } = await withCv();
  await save({ skillOrder: ["Welding", "SQL", "QGIS"] });
  assert.deepEqual((await workspace(listCvs))[0]?.skillOrder, ["SQL", "QGIS"]);
});

void test("a save of an entry kept out of CVs, or of a CV that is gone, changes nothing", async () => {
  const { workspace, cv, role, nights, save } = await withCv();
  const before = await workspace(listCvs);
  await assert.rejects(save({ name: "Nights", entries: [role, nights] }), EntryKeptOut);
  await assert.rejects(save({ id: String(cv + 1), name: "Gone" }), CvNotFound);
  assert.deepEqual(await workspace(listCvs), before);
});

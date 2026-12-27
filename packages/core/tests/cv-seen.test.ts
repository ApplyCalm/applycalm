// The mark of a CV as a phone shows it: every change of what the person read there makes another.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { cvSeen } from "../src/cv-seen.ts";
import { keepOriginal, sendOriginal, withOriginals } from "../src/cv-originals.ts";
import { addCv, CvNotFound, listCvs, updateCv } from "../src/cvs.ts";
import { addEntry, type Entry, saveProfile, updateEntry } from "../src/profile.ts";
import { removeCv } from "../src/remove-cv.ts";
import { storageLayer } from "../src/storage.ts";
import { failure } from "./fit-job.ts";
import { inFolder, run as runOn } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const PROFILE = {
  fullName: "Rana Example",
  headline: null,
  notice: null,
  languages: [],
  email: "rana@example.com",
  phone: null,
  location: "Leeds",
  links: [],
  workAuthorization: [],
  preferences: {},
};
const ROLE: Entry = {
  type: "role",
  org: "Sample Geo",
  title: "Cartographer",
  startDate: "2021",
  endDate: null,
  bullets: ["Drew train routes."],
  skills: ["QGIS"],
  useInCvs: true,
  roleId: null,
};
const GIVEN = {
  name: "Rana.pdf",
  kind: "pdf" as const,
  bytes: new TextEncoder().encode("%PDF-1.7 a made-up CV"),
  hasText: true,
};

/** A workspace with one CV that shows one of two jobs. */
async function withCv(folder: string) {
  const run = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
    runOn(storageLayer(folder), effect);
  await run(saveProfile(PROFILE));
  const role = await run(addEntry(ROLE));
  const other = await run(addEntry({ ...ROLE, title: "Courier" }));
  const cv = await run(
    addCv({
      name: "Maps",
      language: "en",
      title: "Cartographer",
      summary: "",
      entryIds: [role],
      template: "modern",
    }),
  );
  const seen = () => run(cvSeen(cv));
  const rename = async (name: string) => {
    const [saved] = await run(listCvs);
    if (saved === undefined) assert.fail("The CV is there");
    const { id, lastUsedAt: _used, updatedAt: _updated, ...rest } = saved;
    await run(updateCv(id, { ...rest, name }));
  };
  return { run, role, other, cv, seen, rename };
}

void test("a CV has another mark once anything the phone shows of it is another", () =>
  inFolder(async (folder) => {
    const { run, role, cv, seen, rename } = await withCv(folder);
    const marks = [await seen()];
    const changes = [
      () => rename("Teaching"),
      () => run(updateEntry(role, { ...ROLE, bullets: ["Drew bus routes."] })),
      () => run(saveProfile({ ...PROFILE, email: "rana@example.org" })),
      () => run(withOriginals(folder, keepOriginal(folder, cv, GIVEN))),
      () => run(sendOriginal(cv, false)),
    ];
    for (const change of changes) {
      await change();
      marks.push(await seen());
    }
    assert.equal(new Set(marks).size, changes.length + 1);
  }));

void test("a CV keeps its mark while nothing it shows changes", () =>
  inFolder(async (folder) => {
    const { run, other, seen, rename } = await withCv(folder);
    const before = await seen();
    await run(updateEntry(other, { ...ROLE, title: "Night courier" }));
    await rename("Maps");
    assert.equal(await seen(), before);
  }));

void test("a CV the person removed has no mark", () =>
  inFolder(async (folder) => {
    const { run, cv } = await withCv(folder);
    await run(removeCv(cv));
    assert.ok((await failure(folder, cvSeen(cv))) instanceof CvNotFound);
  }));

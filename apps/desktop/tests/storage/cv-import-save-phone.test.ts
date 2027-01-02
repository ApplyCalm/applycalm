// Save after the review of a file from a phone: it writes nothing that the review did not show, and
// no part the person left out (ARCHITECTURE §8). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { originalOf } from "@applycalm/core/cv-originals";
import { listCvs } from "@applycalm/core/cvs";
import { FIELD, startingFields } from "@applycalm/core/import-fields";
import { readSave } from "@applycalm/core/import-read";
import type { ImportReview, ImportSave } from "@applycalm/core/import-review";
import { addEntry, listEntries, loadProfile } from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { PHONE_FILE, reviewOf } from "../../src/main/cv-import-review.ts";
import { ChoiceRefused, saveImport } from "../../src/main/cv-import-save.ts";
import { tempFolder } from "../temp-folder.ts";

const FILE = "maya-design.pdf";
const LINK = "https://example.com/maya";
const entry = (fields: Partial<ImportProposal["entries"][number]>) => ({
  id: "x",
  type: "project" as const,
  org: "",
  title: "",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  files: [FILE],
  ...fields,
});
const PROPOSAL: ImportProposal = {
  cvs: [
    {
      file: FILE,
      language: "en",
      name: "Design",
      title: "Web designer",
      summary: "Designs sites for small presses.",
      contact: {
        fullName: "Maya Haddad",
        email: "maya@example.com",
        phone: "+44 7700 900481",
        location: "Leeds",
        links: [LINK],
      },
      entryIds: ["moth", "zines", "degree"],
    },
  ],
  entries: [
    entry({
      id: "moth",
      type: "role",
      org: "Pale Moth Press",
      title: "Designer",
      startDate: "2021-03",
      bullets: ["Drew every cover."],
      skills: ["InDesign"],
    }),
    entry({
      id: "zines",
      org: "Pale Moth Press",
      title: "Zine archive",
      startDate: "2022",
      endDate: "2023",
      bullets: ["Scanned the back issues.", "Wrote the index."],
      skills: ["Archiving"],
    }),
    entry({
      id: "degree",
      type: "education",
      org: "Leeds Arts",
      title: "BA in Design",
      startDate: "2015",
      endDate: "2018-06",
    }),
  ],
};
const PDF = {
  name: FILE,
  kind: "pdf" as const,
  bytes: new TextEncoder().encode("%PDF-1.7 made up"),
  hasText: true,
};

const run = <A, E>(folder: string, body: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(Effect.provide(body, storageLayer(folder)));
const fresh = () => tempFolder("import-save-phone");
const saving = (folder: string, input: ImportSave) =>
  run(folder, saveImport(PROPOSAL, input, { folder, files: [PDF], given: PHONE_FILE }));

const saved = Effect.gen(function* () {
  return { profile: yield* loadProfile, entries: yield* listEntries, cvs: yield* listCvs };
});
/** What Save sends of `review` with `changes` made in its fields. */
function inputOf(review: ImportReview, changes: Readonly<Record<string, string>>): ImportSave {
  const fields = { ...startingFields(review), ...changes };
  const read = readSave(review, (name) => fields[name] ?? "");
  assert.ok("input" in read, JSON.stringify(read));
  return read.input;
}
const REVIEW = reviewOf(PROPOSAL, undefined, [], PHONE_FILE);

/** Every text in `value`, a bullet's lines apart. */
function textsIn(value: unknown): readonly string[] {
  if (typeof value === "string") return value.split("\n");
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(textsIn);
}
/** What a person reads of what is saved, without the app's own marks and times. */
async function written(folder: string) {
  const { profile, entries, cvs } = await run(folder, saved);
  const { updatedAt: _, ...facts } = profile ?? { updatedAt: "" };
  return textsIn([
    facts,
    entries.map(({ type: _type, ...rest }) => rest),
    cvs.map(({ name, title, summary, language }) => [name, title, summary, language]),
  ]).filter((text) => text !== "");
}

void test("all that Save writes of a phone's file stands in its review", async () => {
  const folder = fresh();
  await saving(folder, inputOf(REVIEW, {}));
  const shown = new Set(textsIn(REVIEW));
  const texts = await written(folder);
  assert.deepEqual(
    texts.filter((text) => !shown.has(text)),
    [],
  );
  for (const text of ["Designs sites for small presses.", LINK, "2018-06", "Wrote the index."])
    assert.ok(texts.includes(text), text);
});

void test("each part of a phone's file the person leaves out is saved nowhere", async () => {
  const parts: readonly (readonly [Readonly<Record<string, string>>, readonly string[]])[] = [
    [{ [FIELD.cvSummary(0)]: "" }, ["Designs sites for small presses."]],
    [{ [FIELD.link(LINK)]: "" }, [LINK]],
    [{ [FIELD.contact("email")]: "" }, ["maya@example.com"]],
    [{ [FIELD.contact("phone")]: "" }, ["+44 7700 900481"]],
    [{ [FIELD.contact("location")]: "" }, ["Leeds"]],
    [{ [FIELD.keep("zines")]: "" }, ["Zine archive", "Wrote the index.", "Archiving", "2022"]],
    [{ [FIELD.keep("degree")]: "" }, ["BA in Design", "Leeds Arts", "2018-06"]],
    [
      { [FIELD.keep("moth")]: "", [FIELD.keep("zines")]: "" },
      ["Pale Moth Press", "Designer", "2021-03", "Drew every cover.", "InDesign"],
    ],
  ];
  for (const [left, gone] of parts) {
    const folder = fresh();
    const [cv] = await saving(folder, inputOf(REVIEW, left));
    const texts = await written(folder);
    assert.deepEqual(
      gone.filter((text) => texts.includes(text)),
      [],
    );
    // The file still says it, so employers get ApplyCalm's own.
    const own = await run(folder, originalOf(cv ?? 0));
    assert.deepEqual([own?.name, own?.goes], [FILE, false], gone[0]);
  }
});

void test("a job left out with something kept under it is saved with its title and dates alone", async () => {
  const folder = fresh();
  await saving(folder, inputOf(REVIEW, { [FIELD.keep("moth")]: "" }));
  const { entries } = await run(folder, saved);
  const job = entries.find(({ type }) => type === "role");
  assert.deepEqual(
    [job?.title, job?.startDate, job?.bullets, job?.skills],
    ["Designer", "2021-03", [], []],
  );
});

void test("a phone's file with nothing left out or changed goes to employers", async () => {
  const folder = fresh();
  const [cv] = await saving(folder, inputOf(REVIEW, {}));
  assert.equal((await run(folder, originalOf(cv ?? 0)))?.goes, true);
});

void test("a Save that says nothing of the links, or names others than the review, saves nothing", async () => {
  const folder = fresh();
  const all = inputOf(REVIEW, {});
  const { links: _, ...silent } = all;
  const wrong = [silent, { ...all, links: ["https://example.com/other"] }];
  for (const input of wrong)
    await assert.rejects(saving(folder, input), (error) => error instanceof ChoiceRefused);
  // The review of the computer's own files shows neither part, so no Save of one may name them.
  const own = { folder, files: [PDF] };
  const [cv] = all.cvs;
  assert.ok(cv);
  for (const input of [all, { ...silent, cvs: [{ ...cv, noSummary: true as const }] }])
    await assert.rejects(
      run(folder, saveImport(PROPOSAL, { ...input, contact: {} }, own)),
      (error) => error instanceof ChoiceRefused,
    );
  assert.deepEqual(await written(folder), []);
});

void test("a link My profile has already stays there, whatever the person does with the file's", async () => {
  const folder = fresh();
  const { type, org, title } = { type: "role", org: "Mill Lane", title: "Guide" } as const;
  const { id: _id, files: _files, ...held } = entry({ type, org, title });
  await run(folder, addEntry({ ...held, useInCvs: true, roleId: null }));
  await saving(folder, inputOf(REVIEW, {}));
  const again = reviewOf(
    PROPOSAL,
    (await run(folder, loadProfile)) ?? undefined,
    await run(folder, listEntries),
    PHONE_FILE,
  );
  assert.deepEqual([again.whole?.links, again.contact, again.groups], [[], [], []]);
  await saving(folder, inputOf(again, {}));
  assert.deepEqual((await run(folder, loadProfile))?.links, [LINK]);
  assert.equal((await run(folder, listEntries)).length, 4);
});

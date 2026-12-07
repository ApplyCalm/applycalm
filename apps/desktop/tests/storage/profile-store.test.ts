import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addCv } from "@applycalm/core/cvs";
import { addEntry, type Entry, listEntries } from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import {
  NotInProfile,
  readProfile,
  removeRow,
  saveCertification,
  saveEntry,
  saveJob,
  saveJobWork,
  saveStudy,
} from "../../src/main/profile-store.ts";

// Each test's database, in a folder of the build output that git ignores (AGENTS.md, rule 1).
const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "storage-tests");
mkdirSync(runs, { recursive: true });
const fresh = () => mkdtempSync(join(runs, "profile-store-"));
const run = <A, E>(folder: string, body: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(Effect.provide(body, storageLayer(folder)));

// Made-up data only (AGENTS.md, rule 8).
const ROLE: Entry = {
  type: "role",
  org: "Orchard Lane",
  title: "Support engineer",
  startDate: "2021",
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
};
const under = (roleId: number | null, title: string): Entry => ({
  ...ROLE,
  type: "project",
  title,
  startDate: null,
  bullets: ["Wrote the help pages."],
  roleId,
});

void test("a job's new company name reaches the entries saved under it, and no other", async () => {
  const folder = fresh();
  const ids = await run(
    folder,
    Effect.gen(function* () {
      const role = yield* addEntry(ROLE);
      yield* addEntry(under(role, "Help pages"));
      yield* addEntry(under(null, "Refund tickets"));
      return role;
    }),
  );
  const job = {
    jobId: String(ids),
    company: "Orchard Lane Ltd",
    role: "Lead",
    from: "2021",
    to: null,
  };
  assert.equal(await run(folder, saveJob(job)), String(ids));
  const rows = await run(folder, listEntries);
  const byTitle = rows.toSorted((a, b) => a.title.localeCompare(b.title));
  assert.deepEqual(
    byTitle.map((row) => [row.title, row.org]),
    [
      ["Help pages", "Orchard Lane Ltd"],
      ["Lead", "Orchard Lane Ltd"],
      ["Refund tickets", "Orchard Lane"],
    ],
  );
});

void test("a job an import saved with no start year takes a new company name and stays undated", async () => {
  const folder = fresh();
  const id = await run(folder, addEntry({ ...ROLE, startDate: null }));
  const job = { jobId: String(id), company: "Orchard Lane Ltd", role: ROLE.title, from: null };
  assert.equal(await run(folder, saveJob({ ...job, to: null })), String(id));
  const [saved] = await run(folder, listEntries);
  assert.deepEqual([saved?.org, saved?.startDate], ["Orchard Lane Ltd", null]);
});

void test("an entry under no job is edited in place and stays under no job", async () => {
  const folder = fresh();
  const id = await run(folder, addEntry(under(null, "Refund tickets")));
  const input = {
    jobId: null,
    entryId: String(id),
    name: "Refunds",
    text: "Cut the refund tickets by a third.",
    skills: [],
    useInCvs: true,
  };
  const profile = await run(folder, saveEntry(input));
  assert.deepEqual(
    profile.others.map((entry) => [entry.name, entry.text, entry.company]),
    [["Refunds", "Cut the refund tickets by a third.", "Orchard Lane"]],
  );
});

void test("a study and a certification are added, then changed in place", async () => {
  const folder = fresh();
  const study = { studyId: null, what: "BSc", where: "Northgate College", from: null, to: "2019" };
  const added = await run(folder, saveStudy(study));
  const id = added.studies[0]?.id ?? "";
  const changed = await run(folder, saveStudy({ ...study, studyId: id, from: "2016" }));
  assert.deepEqual(changed.studies, [
    { id, what: "BSc", where: "Northgate College", from: 2016, to: 2019 },
  ]);
  const found = { certificationId: null, name: "Web accessibility", issuer: "", year: null };
  const withOne = await run(folder, saveCertification(found));
  const certificationId = withOne.certifications[0]?.id ?? "";
  const named = { ...found, certificationId, issuer: "Inclusive Web Institute", year: "2021" };
  assert.deepEqual((await run(folder, saveCertification(named))).certifications, [
    {
      id: certificationId,
      name: "Web accessibility",
      issuer: "Inclusive Web Institute",
      year: 2021,
    },
  ]);
});

void test("a form names a row of another kind, or none, and nothing is saved", async () => {
  const folder = fresh();
  const role = String(await run(folder, addEntry(ROLE)));
  const study = { studyId: role, what: "BSc", where: "Northgate", from: null, to: null };
  const refused = await run(folder, Effect.flip(saveStudy(study)));
  assert.deepEqual(refused, new NotInProfile({ id: role }));
  const job = { jobId: "99", company: "A", role: "B", from: "2021", to: null };
  assert.deepEqual(await run(folder, Effect.flip(saveJob(job))), new NotInProfile({ id: "99" }));
  assert.equal((await run(folder, listEntries)).length, 1);
});

void test("a job's work is saved on the job, which keeps its company, role, year and use in CVs", async () => {
  const folder = fresh();
  const kept = { ...ROLE, bullets: ["Answered the tickets."], useInCvs: false };
  const id = String(await run(folder, addEntry(kept)));
  const text = "Answered the tickets.\nWrote the replies.";
  const profile = await run(folder, saveJobWork({ jobId: id, text, skills: ["SQL"] }));
  assert.deepEqual(profile.jobs, [
    {
      id,
      company: "Orchard Lane",
      role: "Support engineer",
      from: 2021,
      entries: [],
      work: { text, skills: ["SQL"] },
    },
  ]);
  const [saved] = await run(folder, listEntries);
  assert.equal(saved?.useInCvs, false);
});

void test("a job's work names a job, so an entry's id or a missing one saves nothing", async () => {
  const folder = fresh();
  const role = await run(folder, addEntry(ROLE));
  const entry = String(await run(folder, addEntry(under(role, "Help pages"))));
  for (const jobId of [entry, "99"]) {
    const refused = await run(
      folder,
      Effect.flip(saveJobWork({ jobId, text: "Typed.", skills: [] })),
    );
    assert.deepEqual(refused, new NotInProfile({ id: jobId }));
  }
  const bullets = (await run(folder, listEntries)).map((row) => row.bullets);
  assert.deepEqual(bullets, [[], ["Wrote the help pages."]]);
});

/** Sets the bullets of the entry `id` to text no reader can parse, so My profile cannot be read. */
const spoil = (id: number, bullets: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE experience_items SET verified_bullets_json = ${bullets} WHERE id = ${id}`;
  });

const studies = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`SELECT title FROM experience_items WHERE type = 'education'`;
  return rows.map((row) => String(row["title"]));
});

void test("a save whose answer cannot be read saves nothing, so trying again saves it once", async () => {
  const folder = fresh();
  const role = await run(folder, addEntry(ROLE));
  await run(folder, spoil(role, "not a list"));
  const study = { studyId: null, what: "BSc", where: "Northgate College", from: null, to: null };
  await assert.rejects(run(folder, saveStudy(study)));
  assert.deepEqual(await run(folder, studies), []);
  await run(folder, spoil(role, "[]"));
  await run(folder, saveStudy(study));
  assert.deepEqual(await run(folder, studies), ["BSc"]);
});

void test("removing a job takes its entries off My profile and out of the CVs", async () => {
  const folder = fresh();
  const role = await run(
    folder,
    Effect.gen(function* () {
      const id = yield* addEntry(ROLE);
      const pages = yield* addEntry(under(id, "Help pages"));
      yield* addCv({
        name: "Support",
        language: "en",
        title: "Support engineer",
        summary: "",
        entryIds: [id, pages],
        template: "clean-classic",
      });
      return id;
    }),
  );
  const profile = await run(folder, removeRow(String(role)));
  assert.deepEqual(profile.jobs, []);
  assert.deepEqual(profile.cvs, [{ name: "Support", rows: [] }]);
  assert.deepEqual(await run(folder, readProfile), profile);
});

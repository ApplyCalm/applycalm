import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { keepOriginal, listOriginals, withOriginals } from "@applycalm/core/cv-originals";
import { addCv } from "@applycalm/core/cvs";
import { CvsNotNamed } from "@applycalm/core/keep-out";
import {
  addEntry,
  type Entry,
  listEntries,
  loadProfile,
  saveProfile,
} from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import {
  NoProfileName,
  NotInProfile,
  readProfile,
  removeRow,
  saveCertification,
  saveEntry,
  saveJob,
  saveJobWork,
  savePreferences,
  saveSetupFacts,
  saveStudy,
} from "../../src/main/profile-store.ts";
import { testFolder } from "./folder.ts";

const runs = testFolder("profile-store");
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

void test("job preferences are kept on the profile, and need its contact facts first", async () => {
  const folder = fresh();
  const given = {
    roles: ["Support engineer"],
    places: ["Alexandria"],
    remote: true,
    salary: { low: 30_000, currency: "EGP", per: "month" as const },
  };
  await assert.rejects(run(folder, savePreferences(given)), NotInProfile);
  const contact = {
    fullName: "Rana Example",
    headline: null,
    notice: null,
    languages: [],
    email: "rana@example.com",
    phone: null,
    location: null,
    links: [],
    workAuthorization: [],
    preferences: {},
  };
  await run(folder, saveProfile(contact));
  const view = await run(folder, savePreferences(given));
  assert.deepEqual(view.preferences, given);
  assert.equal(view.contact?.email, "rana@example.com");
  assert.equal((await run(folder, loadProfile))?.preferences["targetRoles"], "Support engineer");
  const none = await run(folder, savePreferences({ roles: [], places: [], remote: false }));
  assert.equal(none.preferences, undefined);
});

const FACTS = {
  place: "Lisbon",
  notice: "One month",
  rightToWork: ["Portugal"],
  languages: ["English"],
  preferences: { roles: ["Support engineer"], places: [], remote: false },
};

void test("the set-up's facts save beside facts longer than the contact form takes", async () => {
  const folder = fresh();
  const imported = {
    fullName: "Sam Orchard",
    headline: "Support engineer",
    email: `${"s".repeat(290)}@example.com`,
    phone: "555 0100",
    links: Array.from({ length: 60 }, (_, at) => `https://site.example/${"a".repeat(400)}/${at}`),
    preferences: { remote: "yes", kept: "as it is" },
  };
  const before = { ...imported, location: "Porto", notice: null, workAuthorization: [] };
  await run(folder, saveProfile({ ...before, languages: [] }));
  await run(folder, saveSetupFacts(FACTS));
  const { updatedAt: _saved, ...after } = (await run(folder, loadProfile)) ?? assert.fail();
  assert.deepEqual(after, {
    ...imported,
    location: "Lisbon",
    notice: "One month",
    workAuthorization: ["Portugal"],
    languages: ["English"],
    preferences: { kept: "as it is", targetRoles: "Support engineer" },
  });
});

void test("a place given in the set-up leaves an imported CV's own file the one that goes", async () => {
  const folder = fresh();
  const given = { name: "cv.pdf", kind: "pdf", bytes: Uint8Array.of(1), hasText: true } as const;
  const goes = async () =>
    [...(await run(folder, listOriginals(folder))).values()].map((o) => o.goes);
  await run(folder, saveSetupFacts({ ...FACTS, name: "Sam Orchard", place: "" }));
  const cv = { name: "Support", language: "en", title: "Support engineer", summary: "" };
  const adding = Effect.gen(function* () {
    const id = yield* addCv({ ...cv, entryIds: [], template: "clean-classic" });
    yield* keepOriginal(folder, id, given);
  });
  await run(folder, withOriginals(folder, adding));
  await run(folder, saveSetupFacts(FACTS));
  assert.deepEqual(await goes(), [true]);
  await run(folder, saveSetupFacts({ ...FACTS, place: "Porto" }));
  assert.deepEqual(await goes(), [false]);
});

void test("the set-up's facts make a profile only when they come with a name", async () => {
  const folder = fresh();
  await assert.rejects(run(folder, saveSetupFacts(FACTS)), NoProfileName);
  assert.equal(await run(folder, loadProfile), undefined);
  const profile = await run(folder, saveSetupFacts({ ...FACTS, name: "Sam Orchard" }));
  assert.deepEqual([profile.contact?.name, profile.contact?.place], ["Sam Orchard", "Lisbon"]);
  assert.deepEqual(profile.preferences, FACTS.preferences);
  // The phone made one meanwhile, and the person saves theirs over it, or gives no name again.
  const over = await run(folder, saveSetupFacts({ ...FACTS, name: "Sam Lake" }));
  assert.equal(over.contact?.name, "Sam Lake");
  assert.equal((await run(folder, saveSetupFacts(FACTS))).contact?.name, "Sam Lake");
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
    profile.others.map((entry) => [entry.id, entry.name, entry.text, entry.company]),
    [[String(id), "Refunds", "Cut the refund tickets by a third.", "Orchard Lane"]],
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
  assert.deepEqual(
    profile.cvs.map(({ name, rows }) => ({ name, rows })),
    [{ name: "Support", rows: [] }],
  );
  assert.deepEqual(await run(folder, readProfile), profile);
});

/** A job with one entry, and two CVs that show both. Answers with the ids, as My profile has them. */
const shownTwice = (folder: string) =>
  run(
    folder,
    Effect.gen(function* () {
      const role = yield* addEntry(ROLE);
      const pages = yield* addEntry(under(role, "Help pages"));
      const cv = {
        language: "en",
        title: "Support engineer",
        summary: "",
        template: "clean-classic",
      };
      const support = yield* addCv({ ...cv, name: "Support", entryIds: [role, pages] });
      const writing = yield* addCv({ ...cv, name: "Writing", entryIds: [pages] });
      return {
        jobId: String(role),
        entryId: String(pages),
        cvs: [
          { id: String(support), name: "Support" },
          { id: String(writing), name: "Writing" },
        ],
      };
    }),
  );
const KEPT_OUT = {
  name: "Help centre",
  text: "Wrote the help pages.",
  skills: [],
  useInCvs: false,
};
const rowsOf = (profile: { cvs: readonly { name: string; rows: readonly string[] }[] }) =>
  Object.fromEntries(profile.cvs.map((cv) => [cv.name, cv.rows]));

void test("an entry kept out of CVs leaves the CVs the person was told of", async () => {
  const folder = fresh();
  const { jobId, entryId, cvs } = await shownTwice(folder);
  assert.deepEqual(
    (await run(folder, readProfile)).cvs.map((cv) => cv.id).toSorted(),
    cvs.map((cv) => cv.id),
  );
  const profile = await run(folder, saveEntry({ jobId, entryId, ...KEPT_OUT, losing: cvs }));
  assert.deepEqual(rowsOf(profile), { Support: [jobId], Writing: [] });
  assert.deepEqual(
    profile.jobs[0]?.entries.map((entry) => [entry.name, entry.useInCvs]),
    [["Help centre", false]],
  );
});

void test("an entry is not kept out, or changed, while a CV the person was not told of shows it", async () => {
  const folder = fresh();
  const { jobId, entryId, cvs } = await shownTwice(folder);
  const before = await run(folder, readProfile);
  for (const losing of [undefined, [], cvs.slice(0, 1)]) {
    const input = { jobId, entryId, ...KEPT_OUT, ...(losing === undefined ? {} : { losing }) };
    const failed = await run(folder, Effect.flip(saveEntry(input)));
    assert.ok(failed instanceof CvsNotNamed);
  }
  assert.deepEqual(await run(folder, readProfile), before);
});

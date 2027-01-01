import assert from "node:assert/strict";
import { test } from "node:test";
import { listCvs } from "@applycalm/core/cvs";
import { addEntry, listEntries, loadProfile, saveProfile } from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { ChoiceRefused, NoName, saveImport } from "../../src/main/cv-import-save.ts";
import { tempFolder } from "../temp-folder.ts";

// Made-up data only (AGENTS.md, rule 8): Maya imports an English and an Arabic design CV.
const EN = "maya-design.pdf";
const AR = "مايا-تصميم.docx";
const contact = (phone: string) => ({
  fullName: "Maya Haddad",
  email: "maya@example.com",
  phone,
  location: "Leeds",
  links: ["https://example.com/maya"],
});
const entry = (fields: Partial<ImportProposal["entries"][number]>) => ({
  id: "x",
  type: "project" as const,
  org: "",
  title: "",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  files: [EN],
  ...fields,
});
const cv = (file: string, language: string, phone: string, entryIds: string[]) => ({
  file,
  language,
  name: language === "ar" ? "تصميم" : "Design",
  title: "Web designer",
  summary: "Designs and builds sites for small presses.",
  contact: contact(phone),
  entryIds,
});
const PROPOSAL: ImportProposal = {
  cvs: [
    cv(EN, "en", "+44 7700 900481", ["corvid", "handoff", "moth", "zines"]),
    cv(AR, "ar", "+44 7700 900127", ["corvid", "handoff"]),
  ],
  entries: [
    entry({ id: "corvid", type: "role", org: "Corvid Studio", title: "Frontend engineer" }),
    entry({
      id: "handoff",
      org: "Corvid Studio",
      title: "Design handoff kit",
      bullets: ["Built it."],
    }),
    entry({ id: "moth", type: "role", org: "Pale Moth Press", title: "Web designer" }),
    entry({ id: "zines", org: "Pale Moth Press", title: "Zine archive" }),
  ],
};
const INPUT = {
  cvs: [
    { file: EN, name: "Design", title: "Web designer" },
    { file: AR, name: "تصميم", title: "مصممة ويب" },
  ],
  contact: { phone: "+44 7700 900127" },
  keep: ["handoff", "zines"],
};

/** Runs `body` on the workspace's SQLite file in `folder`, as the app does. */
const run = <A, E>(folder: string, body: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(Effect.provide(body, storageLayer(folder)));
const fresh = () => tempFolder("import-save");
/** The files of an import whose files this test says nothing of. */
const none = (folder: string) => ({ folder, files: [] });
const saved = Effect.gen(function* () {
  return { profile: yield* loadProfile, entries: yield* listEntries, cvs: yield* listCvs };
});

void test("a first import makes the profile, the jobs, the kept entries and one CV a file", async () => {
  const folder = fresh();
  await run(folder, saveImport(PROPOSAL, INPUT, none(folder)));
  const { profile, entries, cvs } = await run(folder, saved);
  assert.equal(profile?.fullName, "Maya Haddad");
  assert.equal(profile?.phone, "+44 7700 900127", "the phone the person chose");
  assert.deepEqual(profile?.links, ["https://example.com/maya"]);
  const byTitle = new Map(entries.map((found) => [found.title, found]));
  assert.equal(byTitle.get("Design handoff kit")?.roleId, byTitle.get("Frontend engineer")?.id);
  assert.equal(byTitle.get("Zine archive")?.roleId, byTitle.get("Web designer")?.id);
  const ids = (...titles: string[]) => titles.map((title) => byTitle.get(title)?.id);
  assert.deepEqual(
    cvs
      .map((kept) => ({ name: kept.name, title: kept.title, entryIds: kept.entryIds }))
      .toSorted((a, b) => a.name.localeCompare(b.name)),
    [
      {
        name: "Design",
        title: "Web designer",
        entryIds: ids("Frontend engineer", "Design handoff kit", "Web designer", "Zine archive"),
      },
      {
        name: "تصميم",
        title: "مصممة ويب",
        entryIds: ids("Frontend engineer", "Design handoff kit"),
      },
    ],
  );
});

void test("a CV's language is saved by its code, also where the agent gave its name", async () => {
  const folder = fresh();
  const cvs = PROPOSAL.cvs.map((read, at) => ({ ...read, language: ["Both", "Arabic"][at] ?? "" }));
  await run(folder, saveImport({ ...PROPOSAL, cvs }, INPUT, none(folder)));
  assert.deepEqual(
    (await run(folder, listCvs)).map((one) => one.language),
    ["ar", "Both"],
  );
});

void test("what My profile holds is not saved twice, and new entries join its job", async () => {
  const folder = fresh();
  const {
    id: _id,
    files: _files,
    ...held
  } = entry({
    type: "role",
    org: "Corvid Studio",
    title: "Frontend Engineer",
  });
  const roleId = await run(folder, addEntry({ ...held, useInCvs: true, roleId: null }));
  await run(folder, saveImport(PROPOSAL, INPUT, none(folder)));
  const { entries, cvs } = await run(folder, saved);
  const roles = entries.filter((found) => found.type === "role" && found.org === "Corvid Studio");
  assert.deepEqual(
    roles.map((found) => found.id),
    [roleId],
  );
  const handoff = entries.find((found) => found.title === "Design handoff kit");
  assert.equal(handoff?.roleId, roleId);
  assert.ok(
    cvs.every((kept) => kept.entryIds[0] === roleId),
    "each CV shows the held job",
  );
});

void test("an entry the person unticked is not saved, and no CV shows it", async () => {
  const folder = fresh();
  await run(folder, saveImport(PROPOSAL, { ...INPUT, keep: ["handoff"] }, none(folder)));
  const { entries, cvs } = await run(folder, saved);
  assert.equal(
    entries.some((found) => found.title === "Zine archive"),
    false,
  );
  const savedIds = new Set(entries.map((found) => found.id));
  assert.ok(cvs.every((kept) => kept.entryIds.every((id) => savedIds.has(id))));
  assert.equal(cvs.find((kept) => kept.name === "Design")?.entryIds.length, 3);
});

/** My profile with the job at Corvid Studio, and its handoff kit as `useInCvs` has it. */
const heldJob = (folder: string, useInCvs: boolean) =>
  run(
    folder,
    Effect.gen(function* () {
      const {
        id: _id,
        files: _files,
        ...role
      } = entry({
        type: "role",
        org: "Corvid Studio",
        title: "Frontend engineer",
      });
      const roleId = yield* addEntry({ ...role, useInCvs: true, roleId: null });
      const {
        id: _kit,
        files: _from,
        ...kit
      } = entry({
        org: "Corvid Studio",
        title: "Design handoff kit",
      });
      const kitId = yield* addEntry({ ...kit, useInCvs, roleId });
      return { roleId, kitId };
    }),
  );
const shownBy = (cvs: readonly { name: string; entryIds: readonly number[] }[], name: string) =>
  cvs.find((kept) => kept.name === name)?.entryIds;

void test("a CV of the files leaves out an entry My profile keeps out of CVs", async () => {
  const folder = fresh();
  const { roleId, kitId } = await heldJob(folder, false);
  await run(folder, saveImport(PROPOSAL, { ...INPUT, keep: ["zines"] }, none(folder)));
  const { entries, cvs } = await run(folder, saved);
  assert.deepEqual(shownBy(cvs, "تصميم"), [roleId]);
  assert.equal(shownBy(cvs, "Design")?.includes(kitId), false);
  assert.equal(entries.find((found) => found.id === kitId)?.useInCvs, false);
});

void test("a CV of the files that names one entry twice shows it once, where it first stands", async () => {
  const folder = fresh();
  const { roleId, kitId } = await heldJob(folder, true);
  // The files give the job a second time, after the kit, so first and last differ.
  const again = entry({
    id: "corvid-again",
    type: "role",
    org: "Corvid Studio",
    title: "Frontend engineer",
  });
  const proposal: ImportProposal = {
    cvs: [cv(EN, "en", "+44 7700 900481", ["corvid", "handoff", "corvid-again"])],
    entries: [...PROPOSAL.entries, again],
  };
  const input = { ...INPUT, cvs: INPUT.cvs.slice(0, 1), contact: {}, keep: [] };
  await run(folder, saveImport(proposal, input, none(folder)));
  const { cvs } = await run(folder, saved);
  assert.deepEqual(shownBy(cvs, "Design"), [roleId, kitId]);
});

void test("a choice the files did not offer is refused, and nothing is saved", async () => {
  const folder = fresh();
  const before = { headline: null, notice: null, languages: [], workAuthorization: [] };
  await run(folder, saveProfile({ ...contact("+44 7700 900999"), ...before, preferences: {} }));
  const refused = await run(
    folder,
    Effect.flip(
      saveImport(PROPOSAL, { ...INPUT, contact: { phone: "+1 555 0100" } }, none(folder)),
    ),
  );
  assert.ok(refused instanceof ChoiceRefused);
  const { profile, entries, cvs } = await run(folder, saved);
  assert.equal(profile?.phone, "+44 7700 900999");
  assert.deepEqual([entries.length, cvs.length], [0, 0]);
});

void test("a contact fact My profile holds as blank takes the one the files give", async () => {
  const folder = fresh();
  const before = { headline: null, notice: null, languages: [], workAuthorization: [] };
  const blank = { ...contact("+44 7700 900127"), email: " ", location: "" };
  await run(folder, saveProfile({ ...blank, ...before, preferences: {} }));
  await run(folder, saveImport(PROPOSAL, INPUT, none(folder)));
  const { profile } = await run(folder, saved);
  assert.equal(profile?.email, "maya@example.com");
  assert.equal(profile?.location, "Leeds");
});

const titled = async (folder: string) =>
  new Map((await run(folder, listEntries)).map((found) => [found.title, found]));

void test("an unticked job keeps its title and dates only, and a ticked one its details", async () => {
  const folder = fresh();
  const detailed: ImportProposal = {
    ...PROPOSAL,
    entries: PROPOSAL.entries.map((found) =>
      found.type === "role"
        ? { ...found, bullets: [`Worked at ${found.org}.`], skills: ["CSS"] }
        : found,
    ),
  };
  await run(
    folder,
    saveImport(detailed, { ...INPUT, keep: [...INPUT.keep, "moth"] }, none(folder)),
  );
  const byTitle = await titled(folder);
  const details = (title: string) => [byTitle.get(title)?.bullets, byTitle.get(title)?.skills];
  assert.deepEqual(details("Web designer"), [["Worked at Pale Moth Press."], ["CSS"]]);
  assert.deepEqual(details("Frontend engineer"), [[], []]);
});

void test("each entry is saved under the job the review showed it under", async () => {
  const folder = fresh();
  const promoted: ImportProposal = {
    cvs: [cv(EN, "en", "+44 7700 900481", ["eng", "lead", "tiles", "sync"])],
    entries: [
      entry({ id: "eng", type: "role", org: "Kestrel Maps", title: "Engineer", startDate: "2019" }),
      entry({ id: "lead", type: "role", org: "Kestrel Maps", title: "Lead", startDate: "2021-06" }),
      entry({ id: "tiles", org: "Kestrel Maps", title: "Map tiles", startDate: "2020" }),
      entry({ id: "sync", org: "Kestrel Maps", title: "Offline sync" }),
    ].map((found) => (found.id === "eng" ? { ...found, endDate: "2021-05" } : found)),
  };
  const input = { cvs: [{ file: EN, name: "Design", title: "Web designer" }], contact: {} };
  await run(folder, saveImport(promoted, { ...input, keep: ["tiles", "sync"] }, none(folder)));
  const byTitle = await titled(folder);
  const [engineer, lead] = [byTitle.get("Engineer"), byTitle.get("Lead")];
  assert.ok(engineer && lead);
  assert.equal(byTitle.get("Map tiles")?.roleId, engineer.id);
  assert.equal(byTitle.get("Offline sync")?.roleId, lead.id);
});

void test("a job taken again years later is saved as new, and the CV shows the new one", async () => {
  const folder = fresh();
  const {
    id: _id,
    files: _files,
    ...held
  } = entry({
    type: "role",
    org: "Corvid Studio",
    title: "Frontend engineer",
    startDate: "2016",
    endDate: "2018",
  });
  const oldId = await run(folder, addEntry({ ...held, useInCvs: true, roleId: null }));
  const again: ImportProposal = {
    ...PROPOSAL,
    entries: PROPOSAL.entries.map((found) =>
      found.id === "corvid" ? { ...found, startDate: "2024" } : found,
    ),
  };
  await run(folder, saveImport(again, INPUT, none(folder)));
  const { entries, cvs } = await run(folder, saved);
  const roles = entries.filter((found) => found.type === "role" && found.org === "Corvid Studio");
  assert.equal(roles.length, 2);
  const newId = roles.find((found) => found.id !== oldId)?.id;
  assert.ok(cvs.every((kept) => kept.entryIds[0] === newId));
});

/** The proposal as if no file gave the person's name. */
const UNNAMED: ImportProposal = {
  ...PROPOSAL,
  cvs: PROPOSAL.cvs.map((found) => ({ ...found, contact: { ...found.contact, fullName: null } })),
};

void test("with no name in the files or the profile, the name the person wrote is saved", async () => {
  const folder = fresh();
  await run(
    folder,
    saveImport(
      UNNAMED,
      { ...INPUT, contact: { ...INPUT.contact, fullName: " Maya Haddad " } },
      none(folder),
    ),
  );
  const { profile } = await run(folder, saved);
  assert.equal(profile?.fullName, "Maya Haddad");
});

void test("with no name anywhere and none written, nothing is saved", async () => {
  const folder = fresh();
  const refused = await run(folder, Effect.flip(saveImport(UNNAMED, INPUT, none(folder))));
  assert.ok(refused instanceof NoName);
  const { profile, entries } = await run(folder, saved);
  assert.deepEqual([profile, entries.length], [undefined, 0]);
});

void test("a name the files give cannot be replaced by one the person writes", async () => {
  const folder = fresh();
  const written = { ...INPUT, contact: { ...INPUT.contact, fullName: "Someone Else" } };
  const refused = await run(folder, Effect.flip(saveImport(PROPOSAL, written, none(folder))));
  assert.ok(refused instanceof ChoiceRefused);
});

const EDITED = {
  id: "handoff",
  title: "Design handoff kit, second edition",
  bullets: ["Built the kit.", "Taught the studio to use it."],
  skills: ["Figma"],
};

void test("an entry the person edited in the review is saved in their words", async () => {
  const folder = fresh();
  await run(folder, saveImport(PROPOSAL, { ...INPUT, edits: [EDITED] }, none(folder)));
  const byTitle = await titled(folder);
  const handoff = byTitle.get(EDITED.title);
  assert.deepEqual(
    [handoff?.bullets, handoff?.skills, handoff?.roleId],
    [EDITED.bullets, EDITED.skills, byTitle.get("Frontend engineer")?.id],
  );
  assert.equal(byTitle.has("Design handoff kit"), false);
});

void test("a new job's own lines take the person's words, and keep the job's title", async () => {
  const folder = fresh();
  const detailed: ImportProposal = {
    ...PROPOSAL,
    entries: PROPOSAL.entries.map((found) =>
      found.id === "moth" ? { ...found, bullets: ["Worked at the press."] } : found,
    ),
  };
  const edit = { id: "moth", title: "", bullets: ["Ran the press's shop."], skills: ["Shopify"] };
  const keep = [...INPUT.keep, "moth"];
  await run(folder, saveImport(detailed, { ...INPUT, keep, edits: [edit] }, none(folder)));
  const job = (await titled(folder)).get("Web designer");
  assert.deepEqual([job?.bullets, job?.skills], [edit.bullets, edit.skills]);
});

void test("an edit the review did not offer is refused, and nothing is saved", async () => {
  const refusals = [
    { keep: INPUT.keep, edits: [{ ...EDITED, id: "elsewhere" }] },
    { keep: ["zines"], edits: [EDITED] },
    { keep: INPUT.keep, edits: [{ ...EDITED, title: " " }] },
  ];
  for (const { keep, edits } of refusals) {
    const folder = fresh();
    const refused = await run(
      folder,
      Effect.flip(saveImport(PROPOSAL, { ...INPUT, keep, edits }, none(folder))),
    );
    assert.ok(refused instanceof ChoiceRefused, JSON.stringify(edits));
    assert.equal((await run(folder, listEntries)).length, 0);
  }
});

void test("a job of a file that ends before it began is saved as the person says, kept or not", async () => {
  const early = { type: "role" as const, startDate: "2020", endDate: "2019" };
  const proposal: ImportProposal = {
    cvs: [cv(EN, "en", "+44 7700 900481", ["corvid"])],
    entries: [entry({ ...early, id: "corvid", org: "Corvid Studio", title: "Frontend engineer" })],
  };
  const input = { cvs: INPUT.cvs.slice(0, 1), contact: {}, keep: [] };
  const save = (folder: string, more: object) =>
    run(folder, saveImport(proposal, { ...input, ...more }, none(folder)));
  const refused = [{}, { ends: [{ id: "corvid", end: "ended" as const }] }];
  for (const more of [...refused, { ends: [{ id: "corvid", end: "2018" }] }]) {
    const folder = fresh();
    await assert.rejects(save(folder, more), ChoiceRefused);
    assert.deepEqual((await run(folder, saved)).entries, []);
  }
  for (const [end, held] of [
    ["2021", "2021"],
    ["now", null],
  ] as const) {
    const folder = fresh();
    await save(folder, { ends: [{ id: "corvid", end }] });
    const { entries } = await run(folder, saved);
    assert.deepEqual(
      entries.map(({ startDate, endDate }) => [startDate, endDate]),
      [["2020", held]],
    );
  }
});

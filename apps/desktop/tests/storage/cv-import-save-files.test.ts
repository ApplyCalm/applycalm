import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listOriginals, sendOriginal } from "@applycalm/core/cv-originals";
import { listCvs } from "@applycalm/core/cvs";
import { changeEntry } from "@applycalm/core/keep-out";
import { addEntry, type Entry, listEntries } from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { saveImport } from "../../src/main/cv-import-save.ts";
import { tempFolder } from "../temp-folder.ts";

// Made-up data only (AGENTS.md, rule 8): Maya imports an English and an Arabic design CV.
const EN = "maya-design.pdf";
const AR = "مايا-تصميم.docx";
const cv = (file: string, language: string, entryIds: string[]) => ({
  file,
  language,
  name: "Design",
  title: "Web designer",
  summary: "Designs and builds sites for small presses.",
  contact: { fullName: "Maya Haddad", email: null, phone: null, location: null, links: [] },
  entryIds,
});
const PROPOSAL: ImportProposal = {
  cvs: [cv(EN, "en", ["handoff", "zines"]), cv(AR, "ar", ["zines"])],
  entries: ["handoff", "zines"].map((id) => ({
    id,
    type: "project",
    org: "Corvid Studio",
    title: id === "handoff" ? "Design handoff kit" : "Zine archive",
    startDate: null,
    endDate: null,
    bullets: ["Built it."],
    skills: [],
    files: [EN],
  })),
};
const INPUT = {
  cvs: [
    { file: EN, name: "Design", title: "Web designer" },
    { file: AR, name: "تصميم", title: "مصممة ويب" },
  ],
  contact: {},
  keep: ["handoff", "zines"],
};

/** Runs `body` on the workspace's SQLite file in `folder`, as the app does. */
const run = <A, E>(folder: string, body: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(Effect.provide(body, storageLayer(folder)));
const fresh = () => tempFolder("import-files");
const bytesOf = (text: string) => new TextEncoder().encode(text);
const GIVEN = [
  { name: EN, kind: "pdf" as const, bytes: bytesOf("%PDF-1.7 Maya's own design"), hasText: true },
  { name: AR, kind: "docx" as const, bytes: bytesOf("PK the Arabic one"), hasText: true },
];
/**
 * Which files go to employers once `input` is saved, by the name the person gave each, when My
 * profile held `held` before.
 */
const going = async (
  input: Parameters<typeof saveImport>[1],
  proposal = PROPOSAL,
  held: readonly Entry[] = [],
) => {
  const folder = fresh();
  for (const entry of held) await run(folder, addEntry(entry));
  await run(folder, saveImport(proposal, input, { folder, files: GIVEN }));
  const kept = [...(await run(folder, listOriginals(folder))).values()];
  return Object.fromEntries(kept.map(({ name, goes }) => [name, goes]));
};

void test("each CV keeps the file it came from, which goes to employers", async () => {
  assert.deepEqual(await going(INPUT), { [EN]: true, [AR]: false }, "the Arabic title was edited");
  assert.deepEqual(
    await going({ ...INPUT, cvs: [{ file: AR, name: "تصميم", title: "Web designer" }] }),
    { [AR]: true },
    "a CV the person left out keeps no file",
  );
});

void test("a CV the person changed in the review goes out as ApplyCalm's PDF, with its file kept", async () => {
  const [english] = INPUT.cvs;
  assert.ok(english);
  const one = { ...INPUT, cvs: [english] };
  const same = { id: "handoff", title: "Design handoff kit", bullets: ["Built it."], skills: [] };
  assert.deepEqual(
    await going({ ...one, keep: ["handoff"] }),
    { [EN]: false },
    "an unticked entry",
  );
  assert.deepEqual(
    await going({ ...one, edits: [{ ...same, bullets: ["Built it for two teams."] }] }),
    { [EN]: false },
    "an edited entry",
  );
  assert.deepEqual(await going({ ...one, edits: [same] }), { [EN]: true }, "an edit undone");
  assert.deepEqual(await going({ ...INPUT, cvs: [{ ...english, name: "Mine" }] }), { [EN]: true });
});

void test("a file whose dates the person put right goes out as ApplyCalm's PDF", async () => {
  const [handoff, zines] = PROPOSAL.entries;
  assert.ok(handoff && zines);
  const early = {
    ...PROPOSAL,
    entries: [{ ...handoff, startDate: "2020", endDate: "2019" }, zines],
  };
  const cvs = INPUT.cvs.map((kept) => ({ ...kept, title: "Web designer" }));
  assert.deepEqual(await going({ ...INPUT, cvs }), { [EN]: true, [AR]: true });
  const ends = [{ id: "handoff", end: "2021" }];
  assert.deepEqual(await going({ ...INPUT, cvs, ends }, early), { [EN]: false, [AR]: true });
});

void test("a file goes out with no entry the person unticked, also when the CV's own list left it out", async () => {
  const [design] = PROPOSAL.cvs;
  const [english] = INPUT.cvs;
  assert.ok(design && english);
  // The entry names the file, and the file's CV does not name the entry.
  const unlisted = { ...PROPOSAL, cvs: [{ ...design, entryIds: ["zines"] }] };
  const one = { ...INPUT, cvs: [english] };
  assert.deepEqual(await going({ ...one, keep: ["zines"] }, unlisted), { [EN]: false });
  assert.deepEqual(await going(one, unlisted), { [EN]: true }, "every entry was kept");
});

void test("a file stops when an entry it holds is kept out of CVs later, though its CV lists it not", async () => {
  const [design] = PROPOSAL.cvs;
  const [english] = INPUT.cvs;
  assert.ok(design && english);
  const unlisted = { ...PROPOSAL, cvs: [{ ...design, entryIds: ["zines"] }] };
  const folder = fresh();
  const input = { ...INPUT, cvs: [english] };
  await run(folder, saveImport(unlisted, input, { folder, files: GIVEN }));
  const [saved] = await run(folder, listCvs);
  const rows = await run(folder, listEntries);
  const handoff = rows.find((row) => row.title === "Design handoff kit");
  const zines = rows.find((row) => row.title === "Zine archive");
  assert.ok(saved && handoff && zines);
  const { id, ...entry } = handoff;
  assert.deepEqual(saved.entryIds, [zines.id], "the CV shows the entries of its own list");
  const goes = async () => (await run(folder, listOriginals(folder))).get(saved.id)?.goes;
  assert.equal(await goes(), true);
  // No CV of ApplyCalm shows the entry, so none is named to the person.
  await run(folder, changeEntry(id, { ...entry, useInCvs: false }, []));
  assert.equal(await goes(), false);
  // The person may still choose the file, and another change stops it again.
  await run(folder, sendOriginal(saved.id, true));
  assert.equal(await goes(), true);
  await run(folder, changeEntry(id, { ...entry, useInCvs: false, title: "Another kit" }, []));
  assert.equal(await goes(), false);
});

void test("a file that says other words than My profile holds of an entry does not go by itself", async () => {
  const [english] = INPUT.cvs;
  assert.ok(english);
  const one = { ...INPUT, cvs: [english], keep: ["handoff"] };
  const row: Entry = {
    type: "project",
    org: "Corvid Studio",
    title: "Zine archive",
    startDate: null,
    endDate: null,
    bullets: ["Built it."],
    skills: [],
    useInCvs: true,
    roleId: null,
  };
  const other: Partial<Entry>[] = [
    { bullets: ["Built it with two others."] },
    { endDate: "2024" },
    { skills: ["Print"] },
    { title: "Zine Archive" },
    { org: "corvid studio" },
    { useInCvs: false },
  ];
  assert.deepEqual(await going(one, PROPOSAL, [row]), { [EN]: true }, "the same words");
  for (const change of other)
    assert.deepEqual(
      await going(one, PROPOSAL, [{ ...row, ...change }]),
      { [EN]: false },
      JSON.stringify(change),
    );
});

/** The proposal and input of one more CV, which gives `contact` beside the name. */
const another = (contact: { readonly email?: string; readonly phone?: string }) => {
  const read = cv(EN, "en", []);
  return {
    proposal: { cvs: [{ ...read, contact: { ...read.contact, ...contact } }], entries: [] },
    input: { cvs: [{ file: EN, name: "Design", title: read.title }], contact: {}, keep: [] },
  };
};
/** Saves each import in turn, and gives which CV's file goes to employers. */
const inTurn = async (imports: readonly ReturnType<typeof another>[]) => {
  const folder = fresh();
  for (const { proposal, input } of imports)
    await run(folder, saveImport(proposal, input, { folder, files: GIVEN }));
  return [...(await run(folder, listOriginals(folder))).values()].map(({ goes }) => goes);
};

void test("a later CV that fills an empty contact fact leaves the files of the others going", async () => {
  const phone = another({ phone: "+44 20 7946 0000" });
  assert.deepEqual(await inTurn([another({}), phone]), [true, true]);
});

void test("a file that says another contact fact than the person chose does not go", async () => {
  const [old, now] = ["maya.old@example.com", "maya@example.com"];
  const later = another({ email: old });
  const keeping = (email: string) => ({ ...later, input: { ...later.input, contact: { email } } });
  const first = another({ email: now });
  assert.deepEqual(await inTurn([first, keeping(now)]), [true, false], "the profile's was kept");
  assert.deepEqual(await inTurn([first, keeping(old)]), [false, true], "the new file's was taken");
  assert.deepEqual(await inTurn([first, later]), [true, false], "the profile's stayed unasked");
});

void test("a refused import keeps no file", async () => {
  const folder = fresh();
  const wrong = { ...INPUT, contact: { phone: "+1 555 0100" } };
  await run(folder, Effect.flip(saveImport(PROPOSAL, wrong, { folder, files: GIVEN })));
  assert.equal(existsSync(join(folder, "cvs")), false);
  assert.equal((await run(folder, listOriginals(folder))).size, 0);
});

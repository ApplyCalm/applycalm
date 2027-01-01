// What an import of files adds to a job the person keeps out of CVs (ARCHITECTURE §7, step 1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listOriginals, sendOriginal } from "@applycalm/core/cv-originals";
import { listCvs } from "@applycalm/core/cvs";
import { changeEntry } from "@applycalm/core/keep-out";
import { addEntry, type Entry, listEntries, type StoredEntry } from "@applycalm/core/profile";
import { removeEntry } from "@applycalm/core/remove";
import { storageLayer } from "@applycalm/core/storage";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { saveImport } from "../../src/main/cv-import-save.ts";
import { tempFolder } from "../temp-folder.ts";

// Made-up data only (AGENTS.md, rule 8): Maya imports a CV with a line for each of two jobs.
const FILE = "maya-design.pdf";
const JOB: Entry = {
  type: "role",
  org: "Corvid Studio",
  title: "Frontend engineer",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
};
const found = (id: string, fields: Partial<ImportProposal["entries"][number]>) => {
  const { useInCvs: _use, roleId: _role, ...job } = JOB;
  return { ...job, id, files: [FILE], ...fields };
};
const KIT = found("kit", { type: "project", title: "Design handoff kit", bullets: ["Built it."] });
const PRESS = found("press", { org: "Pale Moth Press", title: "Web designer" });
const ZINES = found("zines", { type: "project", org: PRESS.org, title: "Zine archive" });

/** Imports a file with `entries` when My profile holds the job at Corvid Studio. */
async function imported(useInCvs: boolean, entries: ImportProposal["entries"]) {
  const folder = tempFolder("import-kept-out");
  const contact = { fullName: "Maya Haddad", email: null, phone: null, location: null, links: [] };
  const cv = { file: FILE, language: "en", name: "Design", title: "Web designer", summary: "" };
  const proposal = { cvs: [{ ...cv, contact, entryIds: entries.map(({ id }) => id) }], entries };
  const input = {
    cvs: [{ file: FILE, name: cv.name, title: cv.title }],
    contact: {},
    keep: entries.filter(({ type }) => type !== "role").map(({ id }) => id),
  };
  const given = { name: FILE, kind: "pdf", bytes: Uint8Array.of(1), hasText: true } as const;
  const run = <A, E>(body: Effect.Effect<A, E, SqlClient.SqlClient>) =>
    Effect.runPromise(Effect.provide(body, storageLayer(folder)));
  /** Whether the file goes to employers now. */
  const goesNow = async () => [...(await run(listOriginals(folder))).values()][0]?.goes;
  const importing = Effect.gen(function* () {
    const job = yield* addEntry({ ...JOB, useInCvs });
    const [cvId = 0] = yield* saveImport(proposal, input, { folder, files: [given] });
    const rows = yield* listEntries;
    const named = (title: string) => rows.find((row) => row.title === title);
    const [saved] = yield* listCvs;
    return { job, cvId, named, shows: saved?.entryIds };
  });
  return { ...(await run(importing)), run, goesNow };
}

void test("what a file adds to a job kept out of CVs stays out of them with it", async () => {
  const all = [found("job", {}), KIT, PRESS, ZINES];
  const { job, named, shows } = await imported(false, all);
  const kit = named(KIT.title);
  assert.deepEqual([kit?.roleId, kit?.bullets, kit?.useInCvs], [job, ["Built it."], false]);
  // The other job and its line are for CVs, as the person kept them.
  assert.equal(named(ZINES.title)?.useInCvs, true);
  assert.deepEqual(shows, [named(PRESS.title)?.id, named(ZINES.title)?.id]);
});

void test("a file with a line on a job kept out of CVs does not go by itself", async () => {
  // The file names the job's line alone, so only that can tell that it says what no CV shows.
  assert.equal(await (await imported(true, [KIT])).goesNow(), true);
  const { goesNow, shows } = await imported(false, [KIT]);
  assert.deepEqual([await goesNow(), shows], [false, []]);
});

for (const [what, change] of [
  [
    "corrected",
    ({ id, ...line }: StoredEntry) =>
      changeEntry(id, { ...line, bullets: ["Built it for two teams."] }, []),
  ],
  ["removed", ({ id }: StoredEntry) => removeEntry(id)],
] as const)
  void test(`a file the person chose stops once a line of it that stays out of CVs is ${what}`, async () => {
    const { cvId, named, run, goesNow } = await imported(false, [KIT, PRESS, ZINES]);
    const kit = named(KIT.title);
    assert.ok(kit);
    await run(sendOriginal(cvId, true));
    assert.equal(await goesNow(), true);
    await run(change(kit));
    assert.equal(await goesNow(), false);
  });

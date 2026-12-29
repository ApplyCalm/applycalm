import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication } from "@applycalm/core/applications";
import { listOriginals, originalOf, sendOriginal } from "@applycalm/core/cv-originals";
import { addCv } from "@applycalm/core/cvs";
import { deleteApplication } from "@applycalm/core/delete";
import { saveProfile } from "@applycalm/core/profile";
import { removeCv } from "@applycalm/core/remove-cv";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { createInstance } from "i18next";
import {
  attachOwnFile,
  removeCvAndFile,
  removeWithFiles,
  showOwnFile,
} from "../../src/main/cv-own-file.ts";
import { listCvRows } from "../../src/main/cvs-view.ts";
import { heldJournal } from "../../src/main/held-journal.ts";
import { settleLastQuit } from "../../src/main/last-quit.ts";
import { withRecordingsStill } from "../../src/main/recording-files.ts";
import { exportMarked } from "../../src/main/workspace-export.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { CV_FILE_BYTES_MAX } from "../../src/shared/import.ts";
import { tempFolder } from "../temp-folder.ts";

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test files.
const fixture = (name: string) =>
  fileURLToPath(
    new URL(`../../../../packages/resume-engine/tests/fixtures/${name}`, import.meta.url),
  );
const messages = createInstance();
await messages.init({ lng: "en", resources: {} });

/** A workspace with Rana's CV, saved before the app kept files, and a folder for files to add. */
async function withCv() {
  const folder = tempFolder("own-file");
  const workspace = openWorkspace(join(folder, "workspace"));
  await workspace(
    saveProfile({
      fullName: "Rana Example",
      headline: null,
      notice: null,
      languages: [],
      email: null,
      phone: null,
      location: null,
      links: [],
      workAuthorization: [],
      preferences: {},
    }),
  );
  const cv = await workspace(
    addCv({
      name: "Support",
      language: "en",
      title: "Support engineer",
      summary: "",
      entryIds: [],
      template: "clean-classic",
    }),
  );
  const at = { workspace, folder: join(folder, "workspace") };
  const row = async () => (await workspace(listCvRows(messages, at.folder)))[0];
  /** A file of the person's called `name`, with these bytes. */
  const given = (name: string, bytes: Uint8Array) => {
    writeFileSync(join(folder, name), bytes);
    return join(folder, name);
  };
  return { ...at, cv, row, given };
}

void test("a CV saved without its file takes it later, byte for byte, and then sends it", async () => {
  const { workspace, folder, cv, row, given } = await withCv();
  assert.equal((await row())?.original, null);
  const bytes = readFileSync(fixture("cv.pdf"));
  const added = await attachOwnFile({ workspace, folder }, cv, given("rana.pdf", bytes));
  assert.equal(added, "added");
  assert.deepEqual((await row())?.original, { name: "rana.pdf", hasText: true, goes: true });
  assert.deepEqual(readFileSync(join(folder, "cvs", String(cv), "rana.pdf")), bytes);
  await workspace(sendOriginal(cv, false));
  assert.equal((await row())?.original?.goes, false);
});

void test("a scan is kept too, and the page is told that no text can be read from it", async () => {
  const { workspace, folder, cv, row, given } = await withCv();
  const scan = given("scan.pdf", readFileSync(fixture("blank.pdf")));
  assert.equal(await attachOwnFile({ workspace, folder }, cv, scan), "added");
  assert.deepEqual((await row())?.original, { name: "scan.pdf", hasText: false, goes: true });
});

void test("a file import would turn away is turned away here too, and nothing is kept", async () => {
  const { workspace, folder, cv, given } = await withCv();
  const at = { workspace, folder };
  const notes = given("notes.pdf", new TextEncoder().encode("Just some notes"));
  assert.equal(await attachOwnFile(at, cv, notes), "notCv");
  const damaged = given("damaged.pdf", new TextEncoder().encode("%PDF-1.7 and no more"));
  assert.equal(await attachOwnFile(at, cv, damaged), "unopened");
  const big = given("big.pdf", new TextEncoder().encode("%PDF-1.7"));
  truncateSync(big, CV_FILE_BYTES_MAX + 1);
  assert.equal(await attachOwnFile(at, cv, big), "tooBig");
  assert.equal(await attachOwnFile(at, cv, join(folder, "gone.pdf")), "unopened");
  assert.equal(existsSync(join(folder, "cvs")), false);
});

void test("showing the file names the one kept, and fails once it is no longer the person's", async () => {
  const { workspace, folder, cv, row, given } = await withCv();
  await attachOwnFile(
    { workspace, folder },
    cv,
    given("rana.pdf", readFileSync(fixture("cv.pdf"))),
  );
  const kept = join(folder, "cvs", String(cv), "rana.pdf");
  const shown: string[] = [];
  await showOwnFile({ workspace, folder }, cv, (path) => shown.push(path));
  assert.deepEqual(shown, [kept]);
  writeFileSync(kept, "changed outside ApplyCalm");
  await assert.rejects(showOwnFile({ workspace, folder }, cv, (path) => shown.push(path)));
  assert.equal(shown.length, 1);
  assert.equal((await row())?.original, null, "the page asks for the file again");
});

void test("showing the file names it as the disk does, when a copy wrote its letters in another way", async () => {
  const { workspace, folder, cv, given } = await withCv();
  const name = "René.pdf".normalize("NFC");
  await attachOwnFile({ workspace, folder }, cv, given(name, readFileSync(fixture("cv.pdf"))));
  const dir = join(folder, "cvs", String(cv));
  renameSync(join(dir, name), join(folder, "moved.pdf"));
  renameSync(join(folder, "moved.pdf"), join(dir, name.normalize("NFD")));
  const shown: string[] = [];
  await showOwnFile({ workspace, folder }, cv, (path) => shown.push(path));
  assert.deepEqual(shown, [join(dir, name.normalize("NFD"))]);
});

void test("removing a CV removes its file, and a file that would not go is reported", async () => {
  const { workspace, folder, cv, given } = await withCv();
  await attachOwnFile(
    { workspace, folder },
    cv,
    given("rana.pdf", readFileSync(fixture("cv.pdf"))),
  );
  await removeCvAndFile({ workspace, folder }, cv, assert.ifError);
  assert.equal(existsSync(join(folder, "cvs", String(cv))), false);
  assert.equal((await workspace(listOriginals(folder))).size, 0);
});

void test("a start removes the file of a CV whose removal the app closed on", async () => {
  const { workspace, folder, cv, given } = await withCv();
  await attachOwnFile(
    { workspace, folder },
    cv,
    given("rana.pdf", readFileSync(fixture("cv.pdf"))),
  );
  await workspace(removeCv(cv));
  assert.equal(existsSync(join(folder, "cvs", String(cv))), true);
  await settleLastQuit({ workspace, folder, journal: heldJournal(folder), failed: assert.ifError });
  assert.equal(existsSync(join(folder, "cvs", String(cv))), false);
});

/** Waits until `done` says so, far longer than a step takes that nothing holds back. */
async function longEnough(workspace: Workspace, folder: string, done: () => boolean) {
  for (let round = 0; round < 500 && !done(); round += 1) await workspace(listOriginals(folder));
}

/** Exports the workspace, and starts `change` just before or after the copy of its database. */
async function exportedAround(
  { workspace, folder }: { readonly workspace: Workspace; readonly folder: string },
  when: "before" | "after",
  change: () => Promise<unknown>,
) {
  const places = join(folder, "..", "copies");
  mkdirSync(places);
  let changing: Promise<unknown> | undefined;
  const begin = async (moment: "before" | "after") => {
    const [copy] = readdirSync(places);
    if (changing !== undefined || copy === undefined || moment !== when) return;
    if (existsSync(join(places, copy, DATABASE_FILE)) !== (when === "after")) return;
    let over = false;
    changing = change().then(() => void (over = true));
    await longEnough(workspace, folder, () => over);
  };
  const watched: Workspace = async (effect) => {
    await begin("before");
    const done = await workspace(effect);
    await begin("after");
    return done;
  };
  const copy = await exportMarked({ workspace: watched, folder, failed: assert.ifError }, places);
  assert.ok(changing, "the change started during the export");
  await changing;
  return { copy, rows: await openWorkspace(copy)(listOriginals(copy)) };
}

void test("an export that began before a CV was removed holds its file, and the file goes after", async () => {
  const { workspace, folder, cv, given } = await withCv();
  const at = { workspace, folder };
  await attachOwnFile(at, cv, given("rana.pdf", readFileSync(fixture("cv.pdf"))));
  const { rows } = await exportedAround(at, "after", () => removeCvAndFile(at, cv, assert.ifError));
  assert.equal(rows.get(cv)?.name, "rana.pdf");
  assert.equal(existsSync(join(folder, "cvs", String(cv))), false);
});

void test("an export that began before a CV got another file holds the one of before", async () => {
  const { workspace, folder, cv, row, given } = await withCv();
  const at = { workspace, folder };
  await attachOwnFile(at, cv, given("rana.pdf", readFileSync(fixture("cv.pdf"))));
  const next = given("next.pdf", readFileSync(fixture("blank.pdf")));
  const { rows } = await exportedAround(at, "after", () => attachOwnFile(at, cv, next));
  assert.equal(rows.get(cv)?.name, "rana.pdf");
  assert.equal((await row())?.original?.name, "next.pdf");
});

/** Whether the exported `copy` names a file of CV `cv`, and whether it holds one. */
const inCopy = async (copy: string, cv: number) => ({
  named: (await openWorkspace(copy)(originalOf(cv))) !== undefined,
  held: existsSync(join(copy, "cvs", String(cv))),
});

void test("a CV removed as an export begins is in its copy with its file, or not at all", async () => {
  const { workspace, folder, cv, given } = await withCv();
  const at = { workspace, folder };
  await attachOwnFile(at, cv, given("rana.pdf", readFileSync(fixture("cv.pdf"))));
  const removing = () => removeCvAndFile(at, cv, assert.ifError);
  const { copy } = await exportedAround(at, "before", removing);
  const { named, held } = await inCopy(copy, cv);
  assert.equal(held, named);
  assert.equal(existsSync(join(folder, "cvs", String(cv))), false);
});

void test("so is a removed CV that goes with the last application that used it", async () => {
  const { workspace, folder, cv, given } = await withCv();
  const at = { workspace, folder };
  await attachOwnFile(at, cv, given("rana.pdf", readFileSync(fixture("cv.pdf"))));
  const id = await workspace(
    addApplication({
      company: "Rihla Maps",
      roleTitle: "Editor",
      location: null,
      sourceUrl: "https://jobs.example.com/2",
      status: "needs_you",
    }),
  );
  await workspace(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE applications SET cv_id = ${cv} WHERE id = ${id}`;
    }),
  );
  await removeCvAndFile(at, cv, assert.ifError);
  assert.equal(existsSync(join(folder, "cvs", String(cv))), true);
  const deleting = () => workspace(deleteApplication(folder, id, join(folder, "aside")));
  const { copy } = await exportedAround(at, "before", () =>
    removeWithFiles(at, deleting, assert.ifError),
  );
  const { named, held } = await inCopy(copy, cv);
  assert.equal(held, named);
  assert.equal(existsSync(join(folder, "cvs", String(cv))), false);
});

void test("a CV is removed at once while an export waits for a recording", async () => {
  const { workspace, folder, cv } = await withCv();
  const places = join(folder, "..", "copies");
  mkdirSync(places);
  const written = Promise.withResolvers<void>();
  const recording = withRecordingsStill(() => written.promise);
  const exporting = exportMarked({ workspace, folder, failed: assert.ifError }, places);
  await longEnough(workspace, folder, () => false);
  let over = false;
  const removing = removeCvAndFile({ workspace, folder }, cv, assert.ifError).then(
    () => void (over = true),
  );
  await longEnough(workspace, folder, () => over);
  const waited = !over;
  written.resolve();
  await Promise.all([recording, exporting, removing]);
  assert.equal(waited, false);
});

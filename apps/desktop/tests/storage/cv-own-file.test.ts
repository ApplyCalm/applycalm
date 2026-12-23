import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { listOriginals, sendOriginal } from "@applycalm/core/cv-originals";
import { addCv } from "@applycalm/core/cvs";
import { saveProfile } from "@applycalm/core/profile";
import { removeCv } from "@applycalm/core/remove-cv";
import { createInstance } from "i18next";
import { attachOwnFile, removeCvAndFile, showOwnFile } from "../../src/main/cv-own-file.ts";
import { listCvRows } from "../../src/main/cvs-view.ts";
import { heldJournal } from "../../src/main/held-journal.ts";
import { settleLastQuit } from "../../src/main/last-quit.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { CV_FILE_BYTES_MAX } from "../../src/shared/import.ts";

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test files.
const fixture = (name: string) =>
  fileURLToPath(
    new URL(`../../../../packages/resume-engine/tests/fixtures/${name}`, import.meta.url),
  );
const messages = createInstance();
await messages.init({ lng: "en", resources: {} });

/** A workspace with Rana's CV, saved before the app kept files, and a folder for files to add. */
async function withCv() {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-own-file-"));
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

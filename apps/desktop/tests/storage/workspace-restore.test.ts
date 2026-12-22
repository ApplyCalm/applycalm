// A copy of a workspace takes the place of the present one (PRD §5), on real folders and SQLite:
// what is refused, that nothing of the present workspace or of the backup changes before the start,
// and a start cut off in the middle.
import assert from "node:assert/strict";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import {
  addApplication,
  applicationFolder,
  listApplications,
  recordJob,
} from "@applycalm/core/applications";
import { append, startRun } from "@applycalm/core/runs";
import { backupDatabase, DATABASE_FILE } from "@applycalm/core/storage";
import { heldJournal } from "../../src/main/held-journal.ts";
import { settleLastQuit } from "../../src/main/last-quit.ts";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import {
  asideOf,
  BackupRefused,
  isRestoreTried,
  keepRestored,
  readBackup,
  stageBackup,
  workspaceFolder,
} from "../../src/main/workspace-restore.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

const root = testFolder("workspace-restore");
const TIME = "20261222-101530";
const FAILED = `workspace-restore-failed-${TIME}`;
const AT = "2026-12-22T10:00:00.000Z";
// Made-up data only (AGENTS.md, rule 8).
const posting = (name: string) => ({
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: `https://jobs.example.com/${name}`,
  status: "in_progress" as const,
});
const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "A posting.",
  language: "en",
};

const links = async (workspace: Workspace) =>
  (await workspace(listApplications)).map((each) => each.sourceUrl);

/** A data folder whose workspace has one job, an export of it, and a job added since. */
async function exported() {
  const data = mkdtempSync(join(root, "data-"));
  const folder = join(data, "workspace");
  const workspace = openWorkspace(folder);
  const first = await workspace(addApplication(posting("first")));
  await workspace(recordJob(folder, first, JOB));
  const dir = await workspace(applicationFolder(first));
  assert.ok(dir !== null);
  const place = mkdtempSync(join(root, "place-"));
  const copy = await exportWorkspace(folder, place, {
    backupDb: (target) => workspace(backupDatabase(target)),
  });
  await workspace(addApplication(posting("since")));
  return { data, folder, workspace, copy, dir };
}

const refusal = async (data: string, folder: string) => {
  try {
    await readBackup(data, folder);
  } catch (error) {
    if (error instanceof BackupRefused) return error.reason;
    throw error;
  }
  return "read";
};

/** Every file under `folder` with its bytes, to show that nothing touched it. */
const bytesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .toSorted()
    .map((file) => [file, readFileSync(file).toString("base64")]);

/** A start that works, up to where it keeps the workspace it opened. */
async function starts(data: string) {
  const folder = await workspaceFolder(data);
  keepRestored(data);
  return folder;
}

const inDatabase = (folder: string, change: string) => {
  const database = new DatabaseSync(join(folder, DATABASE_FILE));
  database.exec(change);
  database.close();
};

void test("a restore brings the exported workspace back, and keeps the present one aside", async () => {
  const { data, folder, copy, dir } = await exported();
  const before = bytesIn(copy);
  const read = await readBackup(data, copy);
  assert.deepEqual(read, { folder: copy, applications: 1, missing: 0 });
  await stageBackup(data, read.folder, TIME);
  assert.deepEqual(bytesIn(copy), before, "the backup changed");
  assert.equal(existsSync(asideOf(data, TIME)), false, "the workspace moved before the start");
  assert.equal(await starts(data), folder);
  assert.deepEqual(await links(openWorkspace(folder)), ["https://jobs.example.com/first"]);
  assert.ok(existsSync(join(folder, dir, "job.md")));
  assert.equal(statSync(join(folder, dir, "job.md")).mode & 0o777, 0o600);
  const aside = await links(openWorkspace(asideOf(data, TIME)));
  assert.deepEqual(aside.map(String).toSorted(), [
    "https://jobs.example.com/first",
    "https://jobs.example.com/since",
  ]);
  assert.deepEqual(readdirSync(data).toSorted(), ["workspace", `workspace-before-restore-${TIME}`]);
});

void test("a start cut off after the workspace moved aside ends the restore at the next one", async () => {
  const { data, folder, copy } = await exported();
  await stageBackup(data, copy, TIME);
  renameSync(folder, asideOf(data, TIME));
  await workspaceFolder(data);
  assert.deepEqual(await links(openWorkspace(folder)), ["https://jobs.example.com/first"]);
  assert.ok(existsSync(join(asideOf(data, TIME), DATABASE_FILE)));
});

void test("a copy cut off half way is dropped at the next start, and the workspace stays", async () => {
  const { data, folder } = await exported();
  mkdirSync(join(data, `workspace-restoring-${TIME}.part`, "applications"), { recursive: true });
  mkdirSync(join(data, "backup-look-0b8f7c52-6a43-4c1e-9d2f-1f0a5e7b9c3d"));
  await workspaceFolder(data);
  assert.deepEqual(readdirSync(data), ["workspace"]);
  assert.equal((await links(openWorkspace(folder))).length, 2);
});

void test("a start deletes no folder of the person's whose name begins as the app's own does", async () => {
  const { data, folder, workspace } = await exported();
  for (const name of ["backup-look-december", "backup-look-abc123", "workspace-restoring-1.part"]) {
    mkdirSync(join(data, name));
    const copy = await exportWorkspace(folder, join(data, name), {
      backupDb: (target) => workspace(backupDatabase(target)),
    });
    await starts(data);
    assert.ok(existsSync(join(copy, DATABASE_FILE)), name);
  }
});

void test("a start that fails on the restored workspace brings the one of before back at the next", async () => {
  const { data, folder, copy } = await exported();
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  assert.equal(isRestoreTried(data), true);
  // The app ended before it kept what it restored.
  const undone: string[] = [];
  await workspaceFolder(data, (kept) => undone.push(kept));
  assert.deepEqual(undone, [join(data, FAILED)]);
  await workspaceFolder(data, (kept) => undone.push(kept));
  assert.equal(undone.length, 1);
  assert.equal(isRestoreTried(data), false);
  assert.equal((await links(openWorkspace(folder))).length, 2);
  assert.deepEqual(readdirSync(data).toSorted(), ["workspace", FAILED]);
  assert.equal((await links(openWorkspace(join(data, FAILED)))).length, 1);
});

void test("a restored workspace is kept once the start's own steps worked on it, and not before", async () => {
  const { data, folder, copy } = await exported();
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  const settle = (workspace: Workspace) =>
    settleLastQuit({ workspace, folder, journal: heldJournal(folder), failed: assert.ifError });
  await assert.rejects(settle(() => Promise.reject(new Error("The database cannot be read"))));
  assert.equal(isRestoreTried(data), true);
  await settle(openWorkspace(folder));
  assert.equal(isRestoreTried(data), false);
});

void test("a way back cut off half way is ended at the next start", async () => {
  const { data, folder, copy } = await exported();
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  renameSync(folder, join(data, FAILED));
  const undone: string[] = [];
  await workspaceFolder(data, (kept) => undone.push(kept));
  assert.deepEqual(undone, [join(data, FAILED)]);
  assert.equal((await links(openWorkspace(folder))).length, 2);
  assert.equal(isRestoreTried(data), false);
});

void test("a second restore in the same second keeps the workspace set aside first", async () => {
  const { data, copy } = await exported();
  for (const _ of [1, 2]) {
    await stageBackup(data, copy, TIME);
    await starts(data);
  }
  assert.deepEqual(readdirSync(data).toSorted(), [
    "workspace",
    `workspace-before-restore-${TIME}`,
    `workspace-before-restore-${TIME}-2`,
  ]);
});

void test("a folder that is no whole workspace of this build is refused, and says why", async () => {
  const { data, folder, copy } = await exported();
  const empty = mkdtempSync(join(root, "empty-"));
  assert.equal(await refusal(data, empty), "notWorkspace");
  writeFileSync(join(empty, DATABASE_FILE), "These words are no database, whatever the name says.");
  assert.equal(await refusal(data, empty), "damaged");
  rmSync(join(empty, DATABASE_FILE));
  inDatabase(empty, "CREATE TABLE notes (words TEXT)");
  assert.equal(await refusal(data, empty), "notWorkspace");
  assert.equal(await refusal(data, folder), "inUse");
  const variant = (name: string) => {
    const to = join(mkdtempSync(join(root, "variant-")), name);
    cpSync(copy, to, { recursive: true });
    return to;
  };
  const newer = variant("newer");
  inDatabase(
    newer,
    "INSERT INTO effect_sql_migrations (migration_id, name) VALUES (9999, 'later')",
  );
  assert.equal(await refusal(data, newer), "otherVersion");
  const cut = variant("cut");
  const whole = readFileSync(join(cut, DATABASE_FILE));
  writeFileSync(join(cut, DATABASE_FILE), whole.subarray(0, whole.length / 2));
  assert.equal(await refusal(data, cut), "damaged");
  const outside = variant("outside");
  // The agent may upload what is in an application's folder, so it is never the workspace itself.
  for (const dir of [
    "../elsewhere",
    ".",
    "",
    "attachments/3",
    "attachments/3/4.png",
    "applications/..",
    "applications",
  ]) {
    inDatabase(outside, `UPDATE applications SET workspace_dir = '${dir}'`);
    assert.equal(await refusal(data, outside), "damaged", dir);
    // A folder changed after it was read is refused as it is copied too.
    await assert.rejects(stageBackup(data, outside, TIME), BackupRefused);
  }
  assert.deepEqual(readdirSync(data), ["workspace"]);
});

void test("a copy whose database lacks a table or a column is refused as it is read and as it is copied", async () => {
  const { data, folder, copy } = await exported();
  for (const change of [
    "DROP TABLE agent_runs",
    "ALTER TABLE agent_choices DROP COLUMN pi_model",
  ]) {
    const lacking = join(mkdtempSync(join(root, "lacking-")), "copy");
    cpSync(copy, lacking, { recursive: true });
    inDatabase(lacking, change);
    assert.equal(await refusal(data, lacking), "damaged", change);
    await assert.rejects(stageBackup(data, lacking, TIME), BackupRefused);
  }
  assert.deepEqual(readdirSync(data), ["workspace"]);
  assert.equal((await links(openWorkspace(folder))).length, 2);
});

void test("a link or a folder in place of a database file is refused, and nothing is read through it", async () => {
  const { data, copy } = await exported();
  const outside = join(mkdtempSync(join(root, "outside-")), "notes");
  writeFileSync(outside, "A file of the person's.");
  for (const name of [DATABASE_FILE, `${DATABASE_FILE}-wal`]) {
    for (const put of [(at: string) => symlinkSync(outside, at), (at: string) => mkdirSync(at)]) {
      const odd = join(mkdtempSync(join(root, "odd-")), "copy");
      cpSync(copy, odd, { recursive: true });
      rmSync(join(odd, name), { force: true });
      put(join(odd, name));
      assert.equal(await refusal(data, odd), "notWorkspace", name);
      await assert.rejects(stageBackup(data, odd, TIME), { reason: "notWorkspace" });
    }
  }
  assert.deepEqual(readdirSync(data), ["workspace"]);
});

void test("the files of an approved CV count as missing when the copy lacks them", async () => {
  const { data, copy, dir } = await exported();
  const approval = { kind: "tailorApproved", kept: [], file: "resume.pdf", at: AT } as const;
  const approved = openWorkspace(copy);
  await approved(append(await approved(startRun(1, "codex")), [approval]));
  assert.equal((await readBackup(data, copy)).missing, 2);
  writeFileSync(join(copy, dir, "resume.pdf"), "%PDF-1.4");
  assert.equal((await readBackup(data, copy)).missing, 1);
  writeFileSync(join(copy, dir, "resume.json"), "{}");
  assert.equal((await readBackup(data, copy)).missing, 0);
});

void test("a copy with a file missing says how many, and one with a link is not used", async () => {
  const { data, folder, copy, dir } = await exported();
  rmSync(join(copy, dir), { recursive: true });
  assert.equal((await readBackup(data, copy)).missing, 1);
  symlinkSync(root, join(copy, "linked"));
  await assert.rejects(stageBackup(data, copy, TIME), BackupRefused);
  assert.deepEqual(readdirSync(data), ["workspace"]);
  assert.equal((await links(openWorkspace(folder))).length, 2);
});

void test("a copy of an earlier build's workspace opens with this build's migrations run", async () => {
  const { data, folder, copy } = await exported();
  inDatabase(
    copy,
    `DELETE FROM effect_sql_migrations WHERE name IN ('cli_model', 'board_form', 'application_language');
     ALTER TABLE agent_choices DROP COLUMN cli_model;
     ALTER TABLE applications DROP COLUMN board_form;
     ALTER TABLE applications DROP COLUMN language;
     ALTER TABLE qa_memory DROP COLUMN language_code;`,
  );
  await stageBackup(data, (await readBackup(data, copy)).folder, TIME);
  await workspaceFolder(data);
  assert.deepEqual(await links(openWorkspace(folder)), ["https://jobs.example.com/first"]);
});

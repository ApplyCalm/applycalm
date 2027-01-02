// What a failed start finds wrong with its workspace, on real folders and SQLite (ARCHITECTURE §9).
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { folderAtStart } from "../../src/main/command/at-start.ts";
import {
  BackupRefused,
  refuseNewer,
  stageBackup,
  workspaceFolder,
  workspaceTrouble,
} from "../../src/main/workspace-restore.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { exported, inDatabase, links, root, TIME } from "./restore-setup.ts";

/** A data folder whose workspace is the exported one, which nothing has open. */
async function closed() {
  const { copy } = await exported();
  const data = mkdtempSync(join(root, "closed-"));
  await stageBackup(data, copy, TIME);
  return { data, folder: await workspaceFolder(data), copy };
}

void test("a start is told that its workspace is damaged, which stays as it was", async () => {
  const { data, folder } = await closed();
  const file = join(folder, DATABASE_FILE);
  const damaged = Buffer.alloc(8192, "damaged ");
  writeFileSync(file, damaged);
  assert.equal(await workspaceTrouble(data), "damaged");
  assert.deepEqual(readFileSync(file), damaged);
  // Nothing of the look at it is left.
  assert.deepEqual(readdirSync(data), ["workspace"]);
});

void test("a workspace of a newer build is refused before anything of it changes", async () => {
  const { data, folder } = await closed();
  refuseNewer(folder);
  inDatabase(
    folder,
    "INSERT INTO effect_sql_migrations (migration_id, name) VALUES (9999, 'later')",
  );
  const before = readFileSync(join(folder, DATABASE_FILE));
  assert.throws(
    () => refuseNewer(folder),
    (error) => error instanceof BackupRefused && error.reason === "otherVersion",
  );
  assert.equal(await workspaceTrouble(data), "newer");
  assert.deepEqual(readFileSync(join(folder, DATABASE_FILE)), before);
});

void test("a migration this build does not know is refused wherever its number stands", async () => {
  for (const change of [
    // Right after this build's newest.
    "INSERT INTO effect_sql_migrations (migration_id, name) SELECT MAX(migration_id) + 1, 'later' FROM effect_sql_migrations",
    "UPDATE effect_sql_migrations SET name = 'later' WHERE migration_id = 20",
  ]) {
    const { folder } = await closed();
    inDatabase(folder, change);
    assert.throws(() => refuseNewer(folder), { reason: "otherVersion" }, change);
  }
});

void test("a file SQLite reads is not called damaged, whatever this build can't use in it", async () => {
  for (const change of [
    // A row of another kind than this build writes, and a migration that fails on good rows.
    "UPDATE applications SET source_url = x'00ff'",
    "DELETE FROM effect_sql_migrations WHERE migration_id = (SELECT MAX(migration_id) FROM effect_sql_migrations)",
    "DROP TABLE agent_runs",
  ]) {
    const { data, folder } = await closed();
    inDatabase(folder, change);
    assert.equal(await workspaceTrouble(data), "misread", change);
  }
});

void test("a start refused for a newer build stays refused for it, whatever a second look finds", async () => {
  const { data, folder } = await closed();
  writeFileSync(join(folder, DATABASE_FILE), Buffer.alloc(8192, "damaged "));
  assert.equal(await workspaceTrouble(data, new BackupRefused("otherVersion")), "newer");
  assert.equal(await workspaceTrouble(data, new BackupRefused("damaged")), "damaged");
});

void test("a workspace whose database is gone is refused, and no new one is made among its files", async () => {
  const { data, folder } = await closed();
  rmSync(join(folder, DATABASE_FILE));
  for (const end of ["-wal", "-shm"]) rmSync(join(folder, DATABASE_FILE + end), { force: true });
  const before = readdirSync(folder, { recursive: true });
  const refused = { reason: "damaged" };
  const start = () => folderAtStart(data, assert.fail, { keepNone: assert.fail });
  await assert.rejects(start, refused);
  assert.equal(await workspaceTrouble(data), "missing");
  // An empty file in its place is no database either.
  writeFileSync(join(folder, DATABASE_FILE), "");
  await assert.rejects(start, refused);
  assert.equal(await workspaceTrouble(data), "damaged");
  rmSync(join(folder, DATABASE_FILE));
  assert.deepEqual(readdirSync(folder, { recursive: true }), before);
});

/** A data folder whose workspace holds `files` alone. */
function holding(files: readonly string[]) {
  const data = mkdtempSync(join(root, "holding-"));
  const folder = join(data, "workspace");
  mkdirSync(folder);
  for (const file of files) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), "[]");
  }
  const start = () => folderAtStart(data, assert.fail, { keepNone: assert.fail });
  return { data, folder, start };
}

// Each is work that only the database names, or that a start on a new one would delete.
const WORK = [
  "applications/2026-12-20-orchard-lane/job.md",
  "attachments/1/1.png",
  "cvs/1/rana.pdf",
  "held-notes.json",
  "held-unsure.json",
  "downloading/whole/1/7f1c/offer.pdf",
];

void test("any work beside a database that is gone shows that one is lost", async () => {
  for (const file of WORK) {
    const { data, start } = holding([file]);
    await assert.rejects(start, { reason: "damaged" }, file);
    assert.equal(await workspaceTrouble(data), "missing", file);
  }
  // What a page had not finished sending is no work.
  const { data, folder, start } = holding(["downloading/half"]);
  mkdirSync(join(folder, "downloading", "whole", "1"), { recursive: true });
  await start();
  assert.equal(await workspaceTrouble(data), undefined);
});

/** Puts a database in `folder` as a crash leaves it that took the side file with its first writes. */
function blank(folder: string): void {
  const database = new DatabaseSync(join(folder, DATABASE_FILE));
  database.exec("PRAGMA user_version = 1");
  database.close();
}

void test("a database with nothing in it is lost beside work, and new without any", async () => {
  for (const file of WORK) {
    const { data, folder, start } = holding([file]);
    blank(folder);
    const refused = await start().catch((error: unknown) => error);
    assert.ok(refused instanceof BackupRefused, file);
    assert.equal(await workspaceTrouble(data, refused), "damaged", file);
  }
  const { data, folder, start } = holding(["downloading/half"]);
  blank(folder);
  // A first start that a crash ended can leave this one too.
  writeFileSync(join(folder, `${DATABASE_FILE}-wal`), "");
  await start();
  assert.equal(await workspaceTrouble(data), undefined);
});

void test("a database that lost only the list of its migrations is refused, and not called damaged", async () => {
  const { data, folder } = await closed();
  inDatabase(folder, "DROP TABLE effect_sql_migrations");
  mkdirSync(join(folder, "cvs"), { recursive: true });
  const start = () => folderAtStart(data, assert.fail, { keepNone: assert.fail });
  const refused = await start().catch((error: unknown) => error);
  assert.ok(refused instanceof BackupRefused);
  assert.equal(await workspaceTrouble(data, refused), "misread");
});

void test("a database behind a link is not called damaged when a start fails for another reason", async () => {
  const { data, folder } = await closed();
  const elsewhere = join(data, "elsewhere.sqlite");
  renameSync(join(folder, DATABASE_FILE), elsewhere);
  symlinkSync(elsewhere, join(folder, DATABASE_FILE));
  assert.equal(await workspaceTrouble(data, new Error("A made-up failure")), undefined);
});

void test("a workspace that is whole, new or missing is not why a start failed", async () => {
  const { data } = await closed();
  assert.equal(await workspaceTrouble(data), undefined);
  const fresh = mkdtempSync(join(root, "fresh-"));
  assert.equal(await workspaceTrouble(fresh), undefined);
  const folder = join(fresh, "workspace");
  mkdirSync(folder);
  refuseNewer(folder);
  assert.equal(await workspaceTrouble(fresh), undefined);
  writeFileSync(join(folder, DATABASE_FILE), "");
  refuseNewer(folder);
  assert.equal(await workspaceTrouble(fresh), undefined);
});

void test("a copy takes the place of a damaged workspace, which is set aside as it was", async () => {
  const { data, folder, copy } = await closed();
  const damaged = Buffer.alloc(8192, "damaged ");
  writeFileSync(join(folder, DATABASE_FILE), damaged);
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  assert.deepEqual(await links(openWorkspace(folder)), ["https://jobs.example.com/first"]);
  const aside = join(data, `workspace-before-restore-${TIME}`, DATABASE_FILE);
  assert.deepEqual(readFileSync(aside), damaged);
});

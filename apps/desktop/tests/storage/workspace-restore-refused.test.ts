// Which copies of a workspace are refused, and what each is called, on real folders and SQLite.
import assert from "node:assert/strict";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { test } from "node:test";
import { applicationFolder } from "@applycalm/core/applications";
import { keepOriginal, listOriginals, withOriginals } from "@applycalm/core/cv-originals";
import { addCv } from "@applycalm/core/cvs";
import { append, startRun } from "@applycalm/core/runs";
import { listSearches } from "@applycalm/core/searches";
import { backupDatabase, DATABASE_FILE } from "@applycalm/core/storage";
import { Effect } from "effect";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import {
  BackupRefused,
  readBackup,
  stageBackup,
  workspaceFolder,
} from "../../src/main/workspace-restore.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { AT, exported, inDatabase, links, root, TIME } from "./restore-setup.ts";

// Made-up data only (AGENTS.md, rule 8).
const CV = {
  name: "Support",
  language: "en",
  title: "Support engineer",
  summary: "Answers people about billing.",
  entryIds: [],
  template: "clean-classic",
};

const refusal = async (data: string, folder: string) => {
  try {
    await readBackup(data, folder);
  } catch (error) {
    if (error instanceof BackupRefused) return error.reason;
    throw error;
  }
  return "read";
};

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

void test("a copy whose rows or migrations cannot be read is damaged, whatever reads them", async () => {
  const { data, copy } = await exported();
  await openWorkspace(copy)(startRun(1, "codex"));
  for (const change of [
    // The database's own columns take these values, and this build cannot use them.
    "UPDATE applications SET workspace_dir = x'00ff'",
    "UPDATE applications SET source_url = x'00ff'",
    "UPDATE agent_runs SET events_json = 'cut off'",
    // The tables are there already, so the first of the four newest migrations cannot run again.
    "DELETE FROM effect_sql_migrations WHERE name IN ('usage', 'usage_price_accounts', 'job_looks', 'look_pages', 'list_ends', 'cv_drafts', 'look_again', 'followed_list', 'handed_messages', 'agent_messages', 'answer_ids')",
  ]) {
    const odd = join(mkdtempSync(join(root, "odd-")), "copy");
    cpSync(copy, odd, { recursive: true });
    inDatabase(odd, change);
    assert.equal(await refusal(data, odd), "damaged", change);
    await assert.rejects(stageBackup(data, odd, TIME), { reason: "damaged" });
  }
  assert.deepEqual(readdirSync(data), ["workspace"]);
});

/** `error` and what it came from, back to the first failure. */
const causesOf = (error: unknown): readonly unknown[] =>
  error instanceof Error ? [error, ...causesOf(error.cause)] : [];

void test("a disk too full to open the copy does not call it damaged", async () => {
  const { data, copy } = await exported();
  const full = Object.assign(new Error("database or disk is full"), {
    code: "ERR_SQLITE_ERROR",
    errcode: 13,
  });
  const calls: { prepare: (this: DatabaseSync, sql: string) => StatementSync } =
    DatabaseSync.prototype;
  const { prepare } = calls;
  // The app's own look at the copy, then the start's.
  for (const query of ["quick_check", "journal_mode"]) {
    const met: string[] = [];
    calls.prepare = function (sql) {
      if (!sql.includes(query)) return prepare.call(this, sql);
      met.push(sql);
      throw full;
    };
    try {
      await assert.rejects(readBackup(data, copy), (error) => causesOf(error).includes(full));
    } finally {
      calls.prepare = prepare;
    }
    assert.equal(met.length, 1, query);
  }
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

void test("the person's own CV file is exported and restored with its CV, and counts when missing", async () => {
  const { data, folder, workspace } = await exported();
  const bytes = new TextEncoder().encode("%PDF-1.7 a made-up CV");
  const given = { name: "Rana Example.pdf", kind: "pdf", bytes, hasText: true } as const;
  const adding = Effect.gen(function* () {
    const cv = yield* addCv(CV);
    yield* keepOriginal(folder, cv, given);
    return cv;
  });
  const cv = await workspace(withOriginals(folder, adding));
  const copy = await exportWorkspace(folder, mkdtempSync(join(root, "place-")), {
    backupDb: (target) => workspace(backupDatabase(target)),
  });
  const file = join("cvs", String(cv), "Rana Example.pdf");
  assert.equal((await readBackup(data, copy)).missing, 0);
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  assert.deepEqual(new Uint8Array(readFileSync(join(folder, file))), bytes);
  assert.equal((await openWorkspace(folder)(listOriginals(folder))).get(cv)?.goes, true);
  rmSync(join(copy, file));
  assert.equal((await readBackup(data, copy)).missing, 1);
  inDatabase(copy, "UPDATE cv_originals SET file = '../../elsewhere.pdf'");
  assert.equal(await refusal(data, copy), "damaged");
});

void test("the person's own CV file an application sent is counted when the copy misses it", async () => {
  const { data, copy, dir } = await exported();
  const workspace = openWorkspace(copy);
  const run = await workspace(startRun(1, "codex"));
  const approve = (file: string) =>
    workspace(append(run, [{ kind: "tailorApproved", kept: [], file, at: AT }]));
  await approve("original/Rana Example CV.pdf");
  // ApplyCalm's PDF and Word file always stand beside the person's own.
  const files = ["resume.json", "resume.pdf", "resume.docx", "original/Rana Example CV.pdf"];
  assert.equal((await readBackup(data, copy)).missing, files.length);
  mkdirSync(join(copy, dir, "original"));
  for (const file of files) writeFileSync(join(copy, dir, file), "made up");
  assert.equal((await readBackup(data, copy)).missing, 0);
  await approve("original/../../../elsewhere.pdf");
  assert.equal(await refusal(data, copy), "damaged");
  // One name that leads elsewhere is enough, also in an approval that a later one replaced.
  await approve("resume.pdf");
  assert.equal(await refusal(data, copy), "damaged");
});

void test("the Word file a form holds is counted when the copy misses it", async () => {
  const { data, copy, dir } = await exported();
  const workspace = openWorkspace(copy);
  const run = await workspace(startRun(1, "codex"));
  await workspace(append(run, [{ kind: "tailorApproved", kept: [], file: "resume.pdf", at: AT }]));
  for (const file of ["resume.json", "resume.pdf"]) writeFileSync(join(copy, dir, file), "made up");
  // An approval of an English CV made no Word file, so nothing is missing without one.
  assert.equal((await readBackup(data, copy)).missing, 0);
  await workspace(append(run, [{ kind: "attached", field: "CV", file: "resume.docx", at: AT }]));
  assert.equal((await readBackup(data, copy)).missing, 1);
  writeFileSync(join(copy, dir, "resume.docx"), "made up");
  assert.equal((await readBackup(data, copy)).missing, 0);
});

void test("a copy that writes a sent file's letters in another way is whole, and gets its name back", async () => {
  const { data, folder, copy, dir } = await exported();
  const workspace = openWorkspace(copy);
  const name = "René.pdf".normalize("NFC");
  const sent = { kind: "tailorApproved", kept: [], file: `original/${name}`, at: AT } as const;
  await workspace(append(await workspace(startRun(1, "codex")), [sent]));
  mkdirSync(join(copy, dir, "original"));
  for (const file of ["resume.json", "resume.pdf", "resume.docx"])
    writeFileSync(join(copy, dir, file), "made up");
  writeFileSync(join(copy, dir, "original", name.normalize("NFD")), "made up");
  // Mac treats both spellings as one file, so only another system can fail here.
  assert.equal((await readBackup(data, copy)).missing, 0);
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  assert.deepEqual(readdirSync(join(folder, dir, "original")), [name]);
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

void test("a job whose posting is gone from its folder counts as one missing file", async () => {
  const { data, copy, dir } = await exported();
  rmSync(join(copy, dir, "job.md"));
  assert.equal((await readBackup(data, copy)).missing, 1);
});

void test("a copy made on Windows finds each application's folder on another system", async () => {
  const { data, folder, copy, dir } = await exported();
  inDatabase(copy, `UPDATE applications SET workspace_dir = '${dir.replaceAll("/", "\\")}'`);
  assert.equal((await readBackup(data, copy)).missing, 0);
  await stageBackup(data, copy, TIME);
  await workspaceFolder(data);
  assert.equal(await openWorkspace(folder)(applicationFolder(1)), dir.replaceAll("\\", "/"));
});

const EARLIER_WORKSPACE = `DELETE FROM effect_sql_migrations WHERE name IN ('cli_model', 'board_form', 'application_language', 'thread_basics', 'active_time', 'cv_edits', 'saved_searches', 'answer_files', 'message_reads', 'message_clears', 'follow_ups', 'application_names', 'followed_employers', 'paired_devices', 'message_fields', 'original_cvs', 'waiting_line', 'step_mode', 'application_profiles', 'limit_waits', 'side_chat', 'message_rewinds', 'forks', 'usage', 'usage_price_accounts', 'job_looks', 'look_pages', 'list_ends', 'cv_drafts', 'look_again', 'followed_list', 'handed_messages', 'agent_messages', 'answer_ids');
     DROP TABLE saved_answer_ids;
     DROP TABLE job_places;
     DROP TABLE cv_drafts;
     DROP TABLE look_pages;
     DROP TABLE found_jobs;
     DROP TABLE job_looks;
     DROP TABLE list_sites;
     DROP TABLE chosen_jobs;
     DROP TABLE forks;
     DROP TABLE usage_counts;
     DROP TABLE usage_prices;
     DROP TABLE usage_account_prices;
     DROP TABLE usage_keeping;
     DROP TABLE application_profiles;
     DROP TABLE side_questions;
     DROP TABLE waiting_line;
     DROP TABLE cv_originals;
     DROP TABLE limit_waits;
     ALTER TABLE applications DROP COLUMN step_mode;
     DROP TABLE paired_devices;
     DROP TABLE follow_ups;
     DROP TABLE refused_jobs;
     DROP TABLE employer_jobs;
     DROP TABLE followed_employers;
     ALTER TABLE thread_state DROP COLUMN name;
     ALTER TABLE thread_state DROP COLUMN search_id;
     DROP TABLE search_agents;
     DROP TABLE saved_searches;
     ALTER TABLE messages DROP COLUMN written_by;
     ALTER TABLE agent_choices DROP COLUMN cli_model;
     ALTER TABLE applications DROP COLUMN board_form;
     ALTER TABLE applications DROP COLUMN language;
     ALTER TABLE qa_memory DROP COLUMN language_code;
     ALTER TABLE thread_state DROP COLUMN settled_at;
     ALTER TABLE thread_state DROP COLUMN unsettled_at;
     DROP TABLE deleted_applications;
     DROP TABLE active_time;
     ALTER TABLE cvs DROP COLUMN skills_json;
     ALTER TABLE cvs DROP COLUMN removed_at;
     DROP TABLE deleted_cvs;
     DROP TABLE answer_files;
     ALTER TABLE messages DROP COLUMN read_run;
     ALTER TABLE messages DROP COLUMN steered_at;
     ALTER TABLE messages DROP COLUMN steered_words;
     ALTER TABLE messages DROP COLUMN steered_nth;
     DROP TABLE message_clears;
     ALTER TABLE messages DROP COLUMN clear_id;
     ALTER TABLE messages DROP COLUMN fields;
     ALTER TABLE messages DROP COLUMN handed;`;

void test("a copy of an earlier build's workspace opens with this build's migrations run", async () => {
  const { data, folder, copy } = await exported();
  inDatabase(copy, EARLIER_WORKSPACE);
  await stageBackup(data, (await readBackup(data, copy)).folder, TIME);
  await workspaceFolder(data);
  const restored = openWorkspace(folder);
  assert.deepEqual(await links(restored), ["https://jobs.example.com/first"]);
  assert.deepEqual(await restored(listSearches), []);
});

void test("a copy in which two applications share one folder is refused", async () => {
  const { data, copy } = await exported();
  inDatabase(
    copy,
    `UPDATE applications SET workspace_dir = replace(workspace_dir, '/', char(92));
     INSERT INTO applications (source_url, status, workspace_dir, created_at, updated_at)
     SELECT source_url || '/2', status, replace(workspace_dir, char(92), '/'), created_at, updated_at
     FROM applications`,
  );
  assert.equal(await refusal(data, copy), "damaged");
});

void test("two names that a Mac or Windows reads as one folder are refused too", async () => {
  for (const [one, other] of [
    ["applications/orchard", "applications/Orchard"],
    ["applications/caf\u00E9", "applications/cafe\u0301"],
  ]) {
    const { data, copy } = await exported();
    inDatabase(
      copy,
      `UPDATE applications SET workspace_dir = '${one}';
       INSERT INTO applications (source_url, status, workspace_dir, created_at, updated_at)
       SELECT source_url || '/2', status, '${other}', created_at, updated_at FROM applications`,
    );
    assert.equal(await refusal(data, copy), "damaged", other);
  }
});

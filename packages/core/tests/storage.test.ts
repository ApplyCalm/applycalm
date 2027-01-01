import assert from "node:assert/strict";
import { chmodSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, ManagedRuntime, Scheduler } from "effect";
import { SqlClient } from "effect/sql";
import { DATABASE_FILE, storageLayer } from "../src/storage.ts";
import { inFolder, plain, run } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";

const columns = (table: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ name: string }>`
      SELECT name FROM pragma_table_info(${table}) ORDER BY cid
    `;
    return rows.map((row) => row.name);
  });

const migrations = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return plain(yield* sql`SELECT migration_id, name FROM effect_sql_migrations`);
});

const settings = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const journal = yield* sql`PRAGMA journal_mode`;
  const keys = yield* sql`PRAGMA foreign_keys`;
  return [plain(journal), plain(keys)];
});

void test("the database and its WAL sidecars are readable only by the person", () =>
  inFolder(async (folder) => {
    const db = join(folder, DATABASE_FILE);
    const wal = `${db}-wal`;
    const shm = `${db}-shm`;
    const previous = process.umask(0o022);
    try {
      await run(
        storageLayer(folder),
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          yield* sql`CREATE TABLE permission_test (value INTEGER)`;
          assert.equal(statSync(db).mode & 0o777, keptMode(0o600));
          assert.equal(statSync(wal).mode & 0o777, keptMode(0o600));
          assert.equal(statSync(shm).mode & 0o777, keptMode(0o600));
        }),
      );
    } finally {
      process.umask(previous);
    }
    assert.equal(DATABASE_FILE, "applycalm.db");
    assert.ok(existsSync(db));
    assert.equal(statSync(db).mode & 0o777, keptMode(0o600));
    chmodSync(db, 0o644);
    await run(storageLayer(folder), Effect.void);
    assert.equal(statSync(db).mode & 0o777, keptMode(0o600));
  }));

void test("the migrations make the profile's two tables, with the columns of §6.2", () =>
  inFolder(async (folder) => {
    const [profile, entries] = await run(
      storageLayer(folder),
      Effect.all([columns("candidate_profile"), columns("experience_items")]),
    );
    assert.deepEqual(profile, [
      "id",
      "full_name",
      "email",
      "phone",
      "location",
      "links_json",
      "work_auth_json",
      "preferences_json",
      "updated_at",
      "headline",
      "notice",
      "languages_json",
    ]);
    assert.deepEqual(entries, [
      "id",
      "type",
      "org",
      "title",
      "start_date",
      "end_date",
      "verified_bullets_json",
      "skills_json",
      "use_in_cvs",
      "role_id",
    ]);
  }));

void test("each migration runs once, however often the folder is opened", () =>
  inFolder(async (folder) => {
    await run(storageLayer(folder), Effect.void);
    const rows = await run(storageLayer(folder), migrations);
    assert.deepEqual(rows, [
      { migration_id: 1, name: "profile" },
      { migration_id: 2, name: "profile_screen" },
      { migration_id: 3, name: "entry_use_in_cvs" },
      { migration_id: 4, name: "entry_role" },
      { migration_id: 5, name: "cvs" },
      { migration_id: 6, name: "applications" },
      { migration_id: 7, name: "runs" },
      { migration_id: 8, name: "qa_memory" },
      { migration_id: 9, name: "status_moves" },
      { migration_id: 10, name: "messages" },
      { migration_id: 11, name: "thread_state" },
      { migration_id: 12, name: "agent_choices" },
      { migration_id: 13, name: "cv_entries" },
      { migration_id: 14, name: "attachments" },
      { migration_id: 15, name: "document_characters" },
      { migration_id: 16, name: "opencode_model" },
      { migration_id: 17, name: "pi_model" },
      { migration_id: 18, name: "cli_model" },
      { migration_id: 19, name: "board_form" },
      { migration_id: 20, name: "application_language" },
      { migration_id: 21, name: "thread_basics" },
      { migration_id: 22, name: "active_time" },
      { migration_id: 23, name: "cv_edits" },
      { migration_id: 24, name: "saved_searches" },
      { migration_id: 25, name: "answer_files" },
      { migration_id: 26, name: "message_reads" },
      { migration_id: 27, name: "message_clears" },
      { migration_id: 28, name: "follow_ups" },
      { migration_id: 29, name: "application_names" },
      { migration_id: 30, name: "followed_employers" },
      { migration_id: 31, name: "paired_devices" },
      { migration_id: 32, name: "message_fields" },
      { migration_id: 33, name: "original_cvs" },
      { migration_id: 34, name: "waiting_line" },
      { migration_id: 35, name: "step_mode" },
      { migration_id: 36, name: "application_profiles" },
      { migration_id: 37, name: "limit_waits" },
      { migration_id: 38, name: "side_chat" },
      { migration_id: 39, name: "message_rewinds" },
      { migration_id: 40, name: "forks" },
      { migration_id: 41, name: "usage" },
      { migration_id: 42, name: "usage_price_accounts" },
      { migration_id: 43, name: "job_looks" },
      { migration_id: 44, name: "look_pages" },
      { migration_id: 45, name: "list_ends" },
      { migration_id: 46, name: "cv_drafts" },
      { migration_id: 47, name: "look_again" },
      { migration_id: 48, name: "followed_list" },
      { migration_id: 49, name: "handed_messages" },
      { migration_id: 50, name: "agent_messages" },
      { migration_id: 51, name: "answer_ids" },
    ]);
    assert.ok((await run(storageLayer(folder), columns("agent_choices"))).includes("pi_model"));
  }));

void test("connections of one process that open a new file at once wait for no one", () =>
  inFolder(async (folder) => {
    // Any fiber gives way after this many steps, long before every table is made.
    const opened = () =>
      Effect.runPromise(
        migrations.pipe(
          Effect.provide(storageLayer(folder)),
          Effect.provideService(Scheduler.MaxOpsBeforeYield, 100),
        ),
      );
    const [first, ...others] = await Promise.all([opened(), opened(), opened()]);
    assert.ok(first.length > 0);
    assert.deepEqual(others, [first, first]);
  }));

/** Adds three entries at `org` to My profile, the last two in a transaction within the first's. */
const addThree = (org: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const lists = { verified_bullets_json: "[]", skills_json: "[]" };
    const add = (title: string) =>
      sql`INSERT INTO experience_items ${sql.insert({ type: "role", org, title, ...lists })}`;
    yield* sql.withTransaction(
      Effect.andThen(add("Clerk"), sql.withTransaction(Effect.andThen(add("Lead"), add("Head")))),
    );
  });

void test("a transaction on one connection of the process never keeps another waiting, however soon its fiber would give way", () =>
  inFolder(async (folder) => {
    const [main, tools] = [storageLayer(folder), storageLayer(folder)].map((layer) =>
      ManagedRuntime.make(layer),
    );
    assert.ok(main !== undefined && tools !== undefined);
    try {
      await Promise.all([main.runPromise(Effect.void), tools.runPromise(Effect.void)]);
      const soon = Effect.provideService(Scheduler.MaxOpsBeforeYield, 1);
      const saved = await Promise.allSettled([
        main.runPromise(soon(addThree("Kestrel Maps"))),
        tools.runPromise(soon(addThree("Heron Books"))),
      ]);
      assert.deepEqual(
        saved.map(({ status }) => status),
        ["fulfilled", "fulfilled"],
      );
      const orgs = Effect.flatMap(
        SqlClient.SqlClient,
        (sql) => sql`SELECT org, COUNT(*) AS entries FROM experience_items GROUP BY org`,
      );
      assert.deepEqual(plain(await main.runPromise(orgs)), [
        { org: "Heron Books", entries: 3 },
        { org: "Kestrel Maps", entries: 3 },
      ]);
    } finally {
      await main.dispose();
      await tools.dispose();
    }
  }));

void test("attachments track extracted characters separately from original bytes", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await run(storageLayer(folder), columns("attachments")), [
      "id",
      "message_id",
      "name",
      "kind",
      "bytes",
      "characters",
    ]);
  }));

void test("the migrations make the cvs table, with the columns of §6.2", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await run(storageLayer(folder), columns("cvs")), [
      "id",
      "name",
      "language",
      "title",
      "summary",
      "entry_ids_json",
      "template",
      "last_used_at",
      "updated_at",
      "skills_json",
      "removed_at",
    ]);
  }));

void test("the file is in WAL mode and checks its foreign keys", () =>
  inFolder(async (folder) => {
    const [journal, keys] = await run(storageLayer(folder), settings);
    assert.deepEqual(journal, [{ journal_mode: "wal" }]);
    assert.deepEqual(keys, [{ foreign_keys: 1 }]);
  }));

void test("the migrations make the applications table, with the columns of §6.2", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await run(storageLayer(folder), columns("applications")), [
      "id",
      "company",
      "role_title",
      "source_url",
      "apply_url",
      "route",
      "ats_type",
      "status",
      "cv_id",
      "posting_state",
      "posting_checked_at",
      "posting_closed_at",
      "fit_summary_json",
      "workspace_dir",
      "applied_at",
      "created_at",
      "location",
      "updated_at",
      "board_form",
      "language",
      "step_mode",
    ]);
  }));

void test("the migrations make the agent_runs and confirmed_sites tables, with the columns of §6.2", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await run(storageLayer(folder), columns("agent_runs")), [
      "id",
      "application_id",
      "harness_id",
      "model_label",
      "parent_run_id",
      "state",
      "pause_reason",
      "events_json",
      "handover_brief_json",
      "started_at",
      "ended_at",
    ]);
    assert.deepEqual(await run(storageLayer(folder), columns("confirmed_sites")), [
      "id",
      "application_id",
      "domain",
      "confirmed_at",
    ]);
  }));

void test("the migrations make the qa_memory table, with the columns of §6.2 and its language", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await run(storageLayer(folder), columns("qa_memory")), [
      "id",
      "question_canonical",
      "question_variants_json",
      "answer_text",
      "category",
      "auto_fill",
      "language",
      "updated_at",
      "language_code",
    ]);
  }));

void test("the migrations make the status_moves table, which keeps each status the person chose", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await run(storageLayer(folder), columns("status_moves")), [
      "id",
      "application_id",
      "status",
      "moved_at",
    ]);
  }));

void test("the migrations make the active_time table, which keeps one length of time for each application", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await run(storageLayer(folder), columns("active_time")), [
      "application_id",
      "active_ms",
    ]);
  }));

void test("the migrations make the messages table, which keeps what the person wrote to the agent", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await run(storageLayer(folder), columns("messages")), [
      "id",
      "application_id",
      "text",
      "sent_at",
      "read_run",
      "steered_at",
      "clear_id",
      "fields",
      "steered_words",
      "steered_nth",
      "handed",
      "written_by",
    ]);
  }));

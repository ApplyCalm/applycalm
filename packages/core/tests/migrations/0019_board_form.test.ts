import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Exit, Layer } from "effect";
import { SqlClient } from "effect/sql";
import profile from "../../src/migrations/0001_profile.ts";
import profileScreen from "../../src/migrations/0002_profile_screen.ts";
import entryUseInCvs from "../../src/migrations/0003_entry_use_in_cvs.ts";
import entryRole from "../../src/migrations/0004_entry_role.ts";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import runs from "../../src/migrations/0007_runs.ts";
import qaMemory from "../../src/migrations/0008_qa_memory.ts";
import statusMoves from "../../src/migrations/0009_status_moves.ts";
import messages from "../../src/migrations/0010_messages.ts";
import threadState from "../../src/migrations/0011_thread_state.ts";
import agentChoices from "../../src/migrations/0012_agent_choices.ts";
import cvEntries from "../../src/migrations/0013_cv_entries.ts";
import attachments from "../../src/migrations/0014_attachments.ts";
import documentCharacters from "../../src/migrations/0015_document_characters.ts";
import openCodeModel from "../../src/migrations/0016_opencode_model.ts";
import piModel from "../../src/migrations/0017_pi_model.ts";
import cliModel from "../../src/migrations/0018_cli_model.ts";
import boardForm from "../../src/migrations/0019_board_form.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0001_profile": profile,
  "0002_profile_screen": profileScreen,
  "0003_entry_use_in_cvs": entryUseInCvs,
  "0004_entry_role": entryRole,
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0007_runs": runs,
  "0008_qa_memory": qaMemory,
  "0009_status_moves": statusMoves,
  "0010_messages": messages,
  "0011_thread_state": threadState,
  "0012_agent_choices": agentChoices,
  "0013_cv_entries": cvEntries,
  "0014_attachments": attachments,
  "0015_document_characters": documentCharacters,
  "0016_opencode_model": openCodeModel,
  "0017_pi_model": piModel,
  "0018_cli_model": cliModel,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );
/** The file as the version before a job board's form was a route left it. */
const before = (folder: string) => layerOf(folder, EARLIER);
/** The same file after this migration alone, as a later one may add columns of its own. */
const after = (folder: string) => layerOf(folder, { ...EARLIER, "0019_board_form": boardForm });

// Made-up data only (AGENTS.md, rule 8).
const AT = "2026-12-05T09:00:00.000Z";
const application = (id: number, route: string | null, address: string | null) => ({
  id,
  company: "Kestrel Maps",
  role_title: `Frontend Engineer ${id}`,
  source_url: `https://board.example/jobs/${id}`,
  apply_url: address,
  route,
  ats_type: null,
  status: "in_progress",
  cv_id: 1,
  posting_state: "open",
  posting_checked_at: AT,
  posting_closed_at: null,
  fit_summary_json: '{"strengths":["Maps"],"gaps":[]}',
  workspace_dir: `applications/kestrel-maps-${id}`,
  applied_at: null,
  created_at: AT,
  location: "Leeds",
  updated_at: AT,
});
const ROWS = [
  application(1, "employer_site", "https://apply.kestrel.example/1"),
  application(2, "board_only", null),
  application(3, "email", null),
  application(4, null, null),
];

const addTheOldWay = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`PRAGMA foreign_keys = ON`;
  yield* sql`INSERT INTO cvs ${sql.insert({
    id: 1,
    name: "Maps",
    language: "en",
    title: "Frontend engineer",
    summary: "",
    entry_ids_json: "[]",
    template: "clean-classic",
    updated_at: AT,
  })}`;
  for (const row of ROWS) yield* sql`INSERT INTO applications ${sql.insert(row)}`;
  yield* sql`INSERT INTO agent_runs ${sql.insert({
    id: 1,
    application_id: 1,
    harness_id: "codex",
    state: "ended",
    events_json: "[]",
    started_at: AT,
  })}`;
  const site = { application_id: 1, domain: "apply.kestrel.example", confirmed_at: AT };
  yield* sql`INSERT INTO confirmed_sites ${sql.insert(site)}`;
  const move = { application_id: 2, status: "in_progress", moved_at: AT };
  yield* sql`INSERT INTO status_moves ${sql.insert(move)}`;
  const message = { id: 1, application_id: 3, text: "Try the design role.", sent_at: AT };
  yield* sql`INSERT INTO messages ${sql.insert(message)}`;
  const file = { message_id: 1, name: "brief.pdf", kind: "pdf", bytes: 12 };
  yield* sql`INSERT INTO attachments ${sql.insert(file)}`;
  yield* sql`INSERT INTO thread_state ${sql.insert({ application_id: 1, pinned: 1 })}`;
  yield* sql`INSERT INTO agent_choices ${sql.insert({ application_id: 4, model: "made-up" })}`;
});

/** Every row of the applications and of each table that refers to one, by table. */
const everyRow = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const tables = [
    "applications",
    "agent_runs",
    "confirmed_sites",
    "status_moves",
    "messages",
    "attachments",
    "thread_state",
    "agent_choices",
  ];
  const rows: Record<string, unknown> = {};
  for (const table of tables) rows[table] = plain(yield* sql`SELECT * FROM ${sql(table)}`);
  return rows;
});

const setFlag = (flag: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE applications SET board_form = ${flag} WHERE id = 2`;
  });

void test("an application saved before keeps every row that refers to it, and goes by no board's form", () =>
  inFolder(async (folder) => {
    await run(before(folder), addTheOldWay);
    const saved = await run(before(folder), everyRow);
    const layer = after(folder);
    const applicationsNow = ROWS.map((row) => ({ ...row, board_form: 0 }));
    assert.deepEqual(await run(layer, everyRow), { ...saved, applications: applicationsNow });
    await run(
      layer,
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        assert.deepEqual(yield* sql`PRAGMA foreign_key_check`, []);
        assert.deepEqual(plain(yield* sql`PRAGMA integrity_check`), [{ integrity_check: "ok" }]);
      }),
    );
  }));

void test("the mark of a board's form is on or off", () =>
  inFolder(async (folder) => {
    await run(before(folder), addTheOldWay);
    const layer = after(folder);
    await run(layer, setFlag(1));
    assert.ok(Exit.isFailure(await run(layer, Effect.exit(setFlag(2)))));
  }));

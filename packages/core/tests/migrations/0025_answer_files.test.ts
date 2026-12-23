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
import applicationLanguage from "../../src/migrations/0020_application_language.ts";
import answerFiles from "../../src/migrations/0025_answer_files.ts";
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
  "0019_board_form": boardForm,
  "0020_application_language": applicationLanguage,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );
/** The file as the version before an answer could hold files left it. */
const before = (folder: string) => layerOf(folder, EARLIER);
/** The same file after this migration alone, as a later one may add columns of its own. */
const after = (folder: string) => layerOf(folder, { ...EARLIER, "0025_answer_files": answerFiles });

// Made-up data only (AGENTS.md, rule 8).
const AT = "2026-12-05T09:00:00.000Z";
const FILES = [
  { id: 1, message_id: 1, name: "form.png", kind: "png", bytes: 64, characters: 0 },
  // The person's second file is gone, so the numbers have a gap, which the files' names keep.
  { id: 3, message_id: 1, name: "brief.pdf", kind: "txt", bytes: 900, characters: 21 },
  { id: 4, message_id: 2, name: "later.odd", kind: "odd", bytes: 12, characters: 0 },
];

const addTheOldWay = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`PRAGMA foreign_keys = ON`;
  yield* sql`INSERT INTO applications ${sql.insert({
    id: 1,
    company: "Kestrel Maps",
    role_title: "Frontend Engineer",
    source_url: "https://jobs.example.com/kestrel-maps",
    status: "in_progress",
    created_at: AT,
    updated_at: AT,
  })}`;
  for (const id of [1, 2])
    yield* sql`INSERT INTO messages ${sql.insert({ id, application_id: 1, text: "See this.", sent_at: AT })}`;
  for (const file of FILES) yield* sql`INSERT INTO attachments ${sql.insert(file)}`;
});

const everyRow = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return {
    messages: plain(yield* sql`SELECT * FROM messages ORDER BY id`),
    attachments: plain(yield* sql`SELECT * FROM attachments ORDER BY id`),
  };
});

const PICTURE = { application_id: 1, question: 1, name: "map.png", kind: "png", bytes: 64 };
const add = (row: Record<string, string | number | null>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`PRAGMA foreign_keys = ON`;
    yield* sql`INSERT INTO answer_files ${sql.insert({ ...PICTURE, ...row })}`;
  });

void test("the files of messages kept before stay as they were, and a message still takes one", () =>
  inFolder(async (folder) => {
    await run(before(folder), addTheOldWay);
    const saved = await run(before(folder), everyRow);
    assert.deepEqual(saved.attachments, FILES);
    const layer = after(folder);
    assert.deepEqual(await run(layer, everyRow), saved);
    const later = { id: 5, message_id: 2, name: "map.png", kind: "png", bytes: 64, characters: 0 };
    await run(
      layer,
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`INSERT INTO attachments ${sql.insert({ ...later, id: null })}`;
      }),
    );
    assert.deepEqual((await run(layer, everyRow)).attachments, [...FILES, later]);
  }));

void test("a file came with the answer to a question, and its number is past any message's", () =>
  inFolder(async (folder) => {
    await run(before(folder), addTheOldWay);
    const layer = after(folder);
    await run(layer, add({ id: 1_000_000_001 }));
    const refused = [
      { id: 1 },
      { id: 1_000_000_001 },
      { application_id: null },
      { application_id: 9 },
      { question: null },
      { question: 0 },
      { characters: -1 },
    ];
    for (const row of refused)
      assert.ok(
        Exit.isFailure(await run(layer, Effect.exit(add({ id: 1_000_000_002, ...row })))),
        JSON.stringify(row),
      );
  }));

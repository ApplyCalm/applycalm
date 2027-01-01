// The workspace folder's SQLite file, opened with every migration applied (ARCHITECTURE §6).
import { join } from "node:path";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer, Scheduler } from "effect";
import { SqlClient } from "effect/sql";
import { ensurePrivateFile, restrictExistingFiles } from "./private-file.ts";
import profile from "./migrations/0001_profile.ts";
import profileScreen from "./migrations/0002_profile_screen.ts";
import entryUseInCvs from "./migrations/0003_entry_use_in_cvs.ts";
import entryRole from "./migrations/0004_entry_role.ts";
import cvs from "./migrations/0005_cvs.ts";
import applications from "./migrations/0006_applications.ts";
import runs from "./migrations/0007_runs.ts";
import qaMemory from "./migrations/0008_qa_memory.ts";
import statusMoves from "./migrations/0009_status_moves.ts";
import messages from "./migrations/0010_messages.ts";
import threadState from "./migrations/0011_thread_state.ts";
import agentChoices from "./migrations/0012_agent_choices.ts";
import cvEntries from "./migrations/0013_cv_entries.ts";
import attachments from "./migrations/0014_attachments.ts";
import documentCharacters from "./migrations/0015_document_characters.ts";

import boardForm from "./migrations/0019_board_form.ts";
import applicationLanguage from "./migrations/0020_application_language.ts";
import threadBasics from "./migrations/0021_thread_basics.ts";
import activeTime from "./migrations/0022_active_time.ts";
import cvEdits from "./migrations/0023_cv_edits.ts";
import savedSearches from "./migrations/0024_saved_searches.ts";
import answerFiles from "./migrations/0025_answer_files.ts";
import messageReads from "./migrations/0026_message_reads.ts";
import messageClears from "./migrations/0027_message_clears.ts";
import followUps from "./migrations/0028_follow_ups.ts";
import applicationNames from "./migrations/0029_application_names.ts";
import followedEmployers from "./migrations/0030_followed_employers.ts";
import pairedDevices from "./migrations/0031_paired_devices.ts";
import messageFields from "./migrations/0032_message_fields.ts";
import originalCvs from "./migrations/0033_original_cvs.ts";
import waitingLine from "./migrations/0034_waiting_line.ts";
import stepMode from "./migrations/0035_step_mode.ts";
import applicationProfiles from "./migrations/0036_application_profiles.ts";
import limitWaits from "./migrations/0037_limit_waits.ts";
import sideChat from "./migrations/0038_side_chat.ts";
import messageRewinds from "./migrations/0039_message_rewinds.ts";
import forks from "./migrations/0040_forks.ts";
import usage from "./migrations/0041_usage.ts";
import usagePriceAccounts from "./migrations/0042_usage_price_accounts.ts";
import jobLooks from "./migrations/0043_job_looks.ts";
import lookPages from "./migrations/0044_look_pages.ts";
import listEnds from "./migrations/0045_list_ends.ts";
import cvDrafts from "./migrations/0046_cv_drafts.ts";
import lookAgain from "./migrations/0047_look_again.ts";
import followedList from "./migrations/0048_followed_list.ts";
import handedMessages from "./migrations/0049_handed_messages.ts";
import agentMessages from "./migrations/0050_agent_messages.ts";
import answerIds from "./migrations/0051_answer_ids.ts";
import cliModel from "./migrations/0018_cli_model.ts";
import piModel from "./migrations/0017_pi_model.ts";
import openCodeModel from "./migrations/0016_opencode_model.ts";

export const DATABASE_FILE = "applycalm.db";

const MIGRATIONS = {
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
  "0021_thread_basics": threadBasics,
  "0022_active_time": activeTime,
  "0023_cv_edits": cvEdits,
  "0024_saved_searches": savedSearches,
  "0025_answer_files": answerFiles,
  "0026_message_reads": messageReads,
  "0027_message_clears": messageClears,
  "0028_follow_ups": followUps,
  "0029_application_names": applicationNames,
  "0030_followed_employers": followedEmployers,
  "0031_paired_devices": pairedDevices,
  "0032_message_fields": messageFields,
  "0033_original_cvs": originalCvs,
  "0034_waiting_line": waitingLine,
  "0035_step_mode": stepMode,
  "0036_application_profiles": applicationProfiles,
  "0037_limit_waits": limitWaits,
  "0038_side_chat": sideChat,
  "0039_message_rewinds": messageRewinds,
  "0040_forks": forks,
  "0041_usage": usage,
  "0042_usage_price_accounts": usagePriceAccounts,
  "0043_job_looks": jobLooks,
  "0044_look_pages": lookPages,
  "0045_list_ends": listEnds,
  "0046_cv_drafts": cvDrafts,
  "0047_look_again": lookAgain,
  "0048_followed_list": followedList,
  "0049_handed_messages": handedMessages,
  "0050_agent_messages": agentMessages,
  "0051_answer_ids": answerIds,
};
const migrations = SqliteMigrator.fromRecord(MIGRATIONS);

/** The name of every migration this build knows, in the order they run. */
export const MIGRATION_NAMES: readonly string[] = Object.keys(MIGRATIONS).toSorted();

// Every connection checks foreign keys and writes ahead, as T3 Code's server sets them.
const settings = (filename: string) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`PRAGMA foreign_keys = ON`;
      yield* sql`PRAGMA journal_mode = WAL`;
      // SQLite otherwise leaves the words of a deleted row in the file until it reuses the space.
      yield* sql`PRAGMA secure_delete = ON`;
      // Tighten the database and any WAL sidecars to 0600 on Unix.
      yield* Effect.promise(() =>
        restrictExistingFiles([filename, `${filename}-wal`, `${filename}-shm`]),
      );
    }),
  );

/** Runs the migrations a file lacks. */
const migrated = () => Layer.effectDiscard(SqliteMigrator.run({ loader: migrations }));

/**
 * A connection to a workspace's file, whose transactions run from BEGIN to COMMIT with no other
 * fiber let in. One let in could wait in this same thread for the lock the transaction holds, so
 * neither would go on until SQLite gives up after 5 s. So a transaction waits for no file or timer.
 */
export const connection = (config: SqliteClient.SqliteClientConfig) =>
  Layer.effectDiscard(
    Effect.map(SqlClient.SqlClient, (sql) => {
      const { withTransaction } = sql;
      const whole: typeof withTransaction = (work) =>
        withTransaction(work).pipe(Effect.provideService(Scheduler.PreventSchedulerYield, true));
      return Object.assign(sql, { withTransaction: whole });
    }),
  ).pipe(Layer.provideMerge(SqliteClient.layer(config)));

const prepareDatabaseFiles = async (filename: string): Promise<void> => {
  await ensurePrivateFile(filename);
  // Tighten any pre-existing WAL/SHM sidecars before SQLite opens them.
  await restrictExistingFiles([`${filename}-wal`, `${filename}-shm`]);
};

/** The SQLite file in `folder`, ready once every migration has run. */
export const storageLayer = (folder: string) => {
  const filename = join(folder, DATABASE_FILE);
  return Layer.mergeAll(settings(filename), migrated()).pipe(
    Layer.provideMerge(
      connection({ filename }).pipe(
        Layer.provide(Layer.effectDiscard(Effect.promise(() => prepareDatabaseFiles(filename)))),
      ),
    ),
  );
};

/** Writes a consistent, private (0600) single-file SQLite backup to `targetFile`. */
export const backupDatabase = (targetFile: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`VACUUM INTO ${targetFile}`;
    yield* Effect.promise(() => restrictExistingFiles([targetFile]));
  });

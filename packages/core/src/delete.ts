// Deleting an application with everything kept of it (T3_FEATURES §2), as T3 Code deletes a
// thread. Saved answers, the profile and the CVs are the person's own and stay. A CV they removed
// goes with the last application that names it.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Effect, Scheduler } from "effect";
import { SqlClient } from "effect/sql";
import { applicationFolder } from "./applications.ts";
import { folderOf } from "./attachments.ts";
import { leaveFamily } from "./fork-hold.ts";
import { markMessages } from "./mention-marks.ts";
import { dropRemovedCvs } from "./remove-cv.ts";

/** The applications whose runs tell of application `id`: as one looked at, suggested or written to. */
const tellingOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ application: number }>`
      SELECT DISTINCT application_id AS application
      FROM agent_runs, json_each(agent_runs.events_json) AS event
      WHERE event.value ->> 'added' = ${id}
        OR (event.value ->> 'kind' = 'approval' AND event.value ->> 'to' = ${id})
        OR (event.value ->> 'kind' = 'lookedAt'
          AND ${id} IN (SELECT value FROM json_each(event.value, '$.applications')))
    `;
    return rows.map(({ application }) => application);
  });

/**
 * Keeps that an agent wrote each message application `id` sent on, without naming it, and answers
 * with the applications of those.
 */
const forgetWriter = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ application: number }>`
      UPDATE messages SET written_by = 0 WHERE written_by = ${id}
      RETURNING application_id AS application
    `;
    return rows.map(({ application }) => application);
  });

/**
 * Deletes the rows that name application `id`, each before the row it names, and takes its name out
 * of the messages that mention it or that its agent wrote. Answers with the applications of those and with the ones whose
 * runs tell of it, as their feeds lose its name.
 */
const deleteRows = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // First, as it reads whether this one was sent.
    yield* leaveFamily(id);
    yield* sql`
      DELETE FROM attachments
      WHERE message_id IN (SELECT id FROM messages WHERE application_id = ${id})
    `;
    yield* sql`DELETE FROM messages WHERE application_id = ${id}`;
    yield* sql`DELETE FROM message_clears WHERE application_id = ${id}`;
    yield* sql`DELETE FROM side_questions WHERE application_id = ${id}`;
    yield* sql`DELETE FROM answer_files WHERE application_id = ${id}`;
    yield* sql`DELETE FROM agent_runs WHERE application_id = ${id} AND parent_run_id IS NOT NULL`;
    yield* sql`DELETE FROM agent_runs WHERE application_id = ${id}`;
    yield* sql`DELETE FROM confirmed_sites WHERE application_id = ${id}`;
    yield* sql`DELETE FROM status_moves WHERE application_id = ${id}`;
    yield* sql`DELETE FROM active_time WHERE application_id = ${id}`;
    yield* sql`DELETE FROM agent_choices WHERE application_id = ${id}`;
    yield* sql`DELETE FROM thread_state WHERE application_id = ${id}`;
    yield* sql`DELETE FROM follow_ups WHERE application_id = ${id}`;
    yield* sql`DELETE FROM waiting_line WHERE application_id = ${id}`;
    yield* sql`DELETE FROM application_profiles WHERE application_id = ${id}`;
    yield* sql`DELETE FROM limit_waits WHERE application_id = ${id}`;
    yield* sql`DELETE FROM chosen_jobs WHERE application_id = ${id}`;
    // What its turns used still counts, in the totals alone, for as long as the person keeps counts.
    yield* sql`UPDATE usage_counts SET application_id = NULL WHERE application_id = ${id}`;
    yield* sql`DELETE FROM applications WHERE id = ${id}`;
    // A link or a notification that names this one must never open a later one (applications.ts).
    yield* sql`UPDATE deleted_applications SET last_id = MAX(last_id, ${id})`;
    yield* dropRemovedCvs;
    const written = yield* forgetWriter(id);
    return [...new Set([...(yield* markMessages), ...(yield* tellingOf(id)), ...written])];
  });

/** The folders of application `id`: its own, once its job is recorded, and its attachments. */
const foldersOf = (workspace: string, id: number) =>
  Effect.map(applicationFolder(id), (own) => [
    ...(own === null ? [] : [join(workspace, own)]),
    folderOf(workspace, id),
  ]);

/** Where the folders of application `id` wait in `staging` until its delete is sure. */
export const deletedIn = (staging: string, id: number): string =>
  join(staging, `deleted-${String(id)}`);

/** Moves each of `folders` that `aside` holds back to its place. */
function putBack(folders: readonly string[], aside: string): void {
  for (const [at, folder] of folders.entries()) {
    const moved = join(aside, String(at));
    if (existsSync(moved)) renameSync(moved, folder);
  }
}

/** Moves each folder that is there into `aside`, and answers how to put them all back. */
function setAside(folders: readonly string[], aside: string): () => void {
  const undo = () => {
    putBack(folders, aside);
    rmSync(aside, { recursive: true, force: true });
  };
  mkdirSync(aside, { recursive: true });
  try {
    for (const [at, folder] of folders.entries())
      if (existsSync(folder)) renameSync(folder, join(aside, String(at)));
  } catch (error) {
    undo();
    throw error;
  }
  return undo;
}

/**
 * Deletes application `id` of `workspace`, all or none: its files move to the folder `aside` in the
 * step that deletes its rows, and come back when that step fails. The caller then removes `aside`,
 * at the latest at the next start, so a disk that keeps a file never brings the rows back. An app
 * that closed within the step left the rows, so that start first puts the files back (`putBackKept`).
 * Answers with the applications whose pages named it.
 */
export const deleteApplication = (workspace: string, id: number, aside: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    let undo: (() => void) | undefined;
    const deleting = Effect.gen(function* () {
      const folders = yield* foldersOf(workspace, id);
      const naming = yield* deleteRows(id);
      undo = yield* Effect.sync(() => setAside(folders, aside));
      return naming;
    });
    return yield* sql.withTransaction(deleting).pipe(
      Effect.onError(() => Effect.sync(() => undo?.())),
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
  });

/**
 * Wipes what deletes left in the file SQLite writes ahead to, where the words of a deleted row stay
 * for as long as the app is open, and after it, as the app never closes the database.
 */
export const wipeDeleted = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ busy: number }>`PRAGMA wal_checkpoint(TRUNCATE)`;
  if (row?.busy !== 0)
    yield* Effect.fail(new Error("The database was in use, so deleted words stay in it."));
});

/**
 * Puts back the files in `staging` of each application that is still there: the app closed after
 * its delete set them aside and before the database kept that its rows were gone.
 */
export const putBackKept = (workspace: string, staging: string) =>
  Effect.gen(function* () {
    const names = yield* Effect.sync(() => (existsSync(staging) ? readdirSync(staging) : []));
    for (const name of names) {
      const id = Number(/^deleted-(\d+)$/u.exec(name)?.[1]);
      if (Number.isNaN(id)) continue;
      const folders = yield* foldersOf(workspace, id).pipe(
        Effect.catchTag("ApplicationNotFound", () => Effect.succeed([])),
      );
      yield* Effect.sync(() => putBack(folders, deletedIn(staging, id)));
    }
  });

/** The addresses of application `id`'s own pages, in full: its job link and its form. */
export const ownAddresses = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ link: string | null; form: string | null }>`
      SELECT source_url AS link, apply_url AS form FROM applications WHERE id = ${id}
    `;
    return rows.flatMap(({ link, form }) => [link, form]).filter((address) => address !== null);
  });

// Deleting an application with everything kept of it (T3_FEATURES §2), as T3 Code deletes a
// thread. Saved answers, the profile and the CVs are the person's own and stay.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Effect, Scheduler } from "effect";
import { SqlClient } from "effect/sql";
import { applicationFolder } from "./applications.ts";
import { folderOf } from "./attachments.ts";
import { runsOf } from "./runs.ts";

/** Deletes the rows that name application `id`, each before the row it names. */
const deleteRows = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      DELETE FROM attachments
      WHERE message_id IN (SELECT id FROM messages WHERE application_id = ${id})
    `;
    yield* sql`DELETE FROM messages WHERE application_id = ${id}`;
    yield* sql`DELETE FROM agent_runs WHERE application_id = ${id} AND parent_run_id IS NOT NULL`;
    yield* sql`DELETE FROM agent_runs WHERE application_id = ${id}`;
    yield* sql`DELETE FROM confirmed_sites WHERE application_id = ${id}`;
    yield* sql`DELETE FROM status_moves WHERE application_id = ${id}`;
    yield* sql`DELETE FROM agent_choices WHERE application_id = ${id}`;
    yield* sql`DELETE FROM thread_state WHERE application_id = ${id}`;
    yield* sql`DELETE FROM applications WHERE id = ${id}`;
    // A link or a notification that names this one must never open a later one (applications.ts).
    yield* sql`UPDATE deleted_applications SET last_id = MAX(last_id, ${id})`;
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
 */
export const deleteApplication = (workspace: string, id: number, aside: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    let undo: (() => void) | undefined;
    const deleting = Effect.gen(function* () {
      const folders = yield* foldersOf(workspace, id);
      yield* deleteRows(id);
      undo = yield* Effect.sync(() => setAside(folders, aside));
    });
    yield* sql.withTransaction(deleting).pipe(
      Effect.onError(() => Effect.sync(() => undo?.())),
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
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

/**
 * The addresses of application `id`'s own pages: its job link, the page that opened, its form, and
 * each site the person was asked about.
 */
export const ownAddresses = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ link: string | null; form: string | null }>`
      SELECT source_url AS link, apply_url AS form FROM applications WHERE id = ${id}
    `;
    const asked = (yield* runsOf(id)).flatMap((run) =>
      run.events.flatMap((event) => {
        if (event.kind === "site") return [event.address];
        if (event.kind !== "step" || event.step !== "openedJob") return [];
        // The step keeps no scheme and no query. An http address stands for its https site too
        // (site.ts), and a path with no number at its end may be one that many jobs share.
        const { detail = "" } = event;
        return /\d[^/]*$/u.test(detail) ? [`http://${detail}`] : [];
      }),
    );
    const kept = rows.flatMap(({ link, form }) => [link, form]);
    return [...new Set([...kept.filter((address) => address !== null), ...asked])];
  });

// Deleting an application with everything kept of it (T3_FEATURES §2), as T3 Code deletes a
// thread. Saved answers, the profile and the CVs are the person's own and stay.
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Effect, Scheduler } from "effect";
import { SqlClient } from "effect/sql";
import { applicationFolder } from "./applications.ts";
import { folderOf } from "./attachments.ts";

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

/** Moves each folder that is there into `aside`, and answers how to put them all back. */
function setAside(folders: readonly string[], aside: string): () => void {
  const moved: (readonly [string, string])[] = [];
  const undo = () => {
    for (const [from, to] of moved) renameSync(to, from);
    rmSync(aside, { recursive: true, force: true });
  };
  mkdirSync(aside, { recursive: true });
  try {
    for (const [at, from] of folders.entries()) {
      if (!existsSync(from)) continue;
      const to = join(aside, String(at));
      renameSync(from, to);
      moved.push([from, to]);
    }
  } catch (error) {
    undo();
    throw error;
  }
  return undo;
}

/**
 * Deletes application `id` of `workspace`, all or none: its files move to the folder `aside` in the
 * step that deletes its rows, and come back when that step fails. The caller then removes `aside`,
 * at the latest at the next start, so a disk that keeps a file never brings the rows back.
 */
export const deleteApplication = (workspace: string, id: number, aside: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    let undo: (() => void) | undefined;
    const deleting = Effect.gen(function* () {
      const own = yield* applicationFolder(id);
      const folders = [...(own === null ? [] : [join(workspace, own)]), folderOf(workspace, id)];
      yield* deleteRows(id);
      undo = yield* Effect.sync(() => setAside(folders, aside));
    });
    yield* sql.withTransaction(deleting).pipe(
      Effect.onError(() => Effect.sync(() => undo?.())),
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
  });

// The workspace opened to be read alone, while the app has it open or not. It runs no migration, so
// only a workspace of this build's own version is read (ARCHITECTURE §9, the command line tool).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { SqliteClient } from "@effect/sql-sqlite-node";
import { Data, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { DATABASE_FILE, MIGRATION_NAMES } from "./storage.ts";

/** Why a workspace is not read: there is none yet, or another build of ApplyCalm wrote it. */
export class WorkspaceUnread extends Data.TaggedError("WorkspaceUnread")<{
  readonly why: "none" | "older" | "newer";
}> {}

const Migration = Schema.Struct({ id: Schema.Int, name: Schema.String });

/** Refuses a database this build would change as it opens, or one from after it. */
const ofThisBuild = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const opened = yield* sql`SELECT 1 FROM sqlite_master WHERE name = 'effect_sql_migrations'`;
  if (opened.length === 0) yield* new WorkspaceUnread({ why: "none" });
  const all = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Migration,
    execute: () =>
      sql`SELECT migration_id AS id, name FROM effect_sql_migrations ORDER BY migration_id`,
  });
  const ran = (yield* all()).map(({ id, name }) => `${String(id).padStart(4, "0")}_${name}`);
  if (ran.some((name, at) => name !== MIGRATION_NAMES[at]))
    yield* new WorkspaceUnread({ why: "newer" });
  if (ran.length < MIGRATION_NAMES.length) yield* new WorkspaceUnread({ why: "older" });
});

/** Runs `reading` on the workspace in `folder` as it is at one moment, and closes it again. */
export const readWorkspace = <A, E>(
  folder: string,
  reading: Effect.Effect<A, E, SqlClient.SqlClient>,
) => {
  const filename = join(folder, DATABASE_FILE);
  if (!existsSync(filename)) return Effect.fail(new WorkspaceUnread({ why: "none" }));
  const read = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.withTransaction(Effect.andThen(ofThisBuild, reading));
  });
  return read.pipe(Effect.provide(SqliteClient.layer({ filename, readonly: true })));
};

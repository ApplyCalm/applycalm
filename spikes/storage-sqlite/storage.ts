// The spike's storage module: one migration and two queries, written against
// Effect SQL's SqlClient. Nothing here names a runtime, so the same code runs on
// Bun and in Electron.
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

export const Application = Schema.Struct({
  id: Schema.Int,
  company: Schema.String,
  role: Schema.String,
  status: Schema.Literals(["draft", "ready", "sent"]),
});

const migrations = SqliteMigrator.fromRecord({
  "0001_create_applications": Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      CREATE TABLE applications (
        id INTEGER PRIMARY KEY,
        company TEXT NOT NULL,
        role TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('draft', 'ready', 'sent'))
      )
    `;
  }),
});

/** One SQLite file, with every migration applied before the layer is ready. */
export const storageLayer = (filename: string) =>
  SqliteMigrator.layer({ loader: migrations }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename })),
  );

export const addApplication = (company: string, role: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO applications ${sql.insert({ company, role, status: "draft" })}`;
  });

export const listApplications = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Application,
    execute: () => sql`SELECT id, company, role, status FROM applications ORDER BY id`,
  });
  return yield* findAll(undefined);
});

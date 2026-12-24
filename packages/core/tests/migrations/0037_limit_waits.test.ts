import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import limitWaits from "../../src/migrations/0037_limit_waits.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = { "0005_cvs": cvs, "0006_applications": applications };
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

// Made-up data only (AGENTS.md, rule 8).
const AT = "2026-12-01T08:00:00.000Z";
const kept = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO applications ${sql.insert({ id: 1, status: "needs_you", created_at: AT, updated_at: AT })}`;
});

void test("an application from before stays as it was, and waits for no reset", () =>
  inFolder(async (folder) => {
    await run(layerOf(folder, EARLIER), kept);
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const jobs = plain(yield* sql`SELECT id, status FROM applications`);
      return { jobs, waits: plain(yield* sql`SELECT * FROM limit_waits`) };
    });
    const after = layerOf(folder, { ...EARLIER, "0037_limit_waits": limitWaits });
    assert.deepEqual(await run(after, read), {
      jobs: [{ id: 1, status: "needs_you" }],
      waits: [],
    });
  }));

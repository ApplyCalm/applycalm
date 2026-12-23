import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import profile from "../../src/migrations/0001_profile.ts";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import threadState from "../../src/migrations/0011_thread_state.ts";
import threadBasics from "../../src/migrations/0021_thread_basics.ts";
import savedSearches from "../../src/migrations/0024_saved_searches.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0001_profile": profile,
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0011_thread_state": threadState,
  "0021_thread_basics": threadBasics,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

void test("applications from before stay outside any search, with their pin and snooze", () =>
  inFolder(async (folder) => {
    const at = "2026-12-01T08:00:00.000Z";
    await run(
      layerOf(folder, EARLIER),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const row = { status: "in_progress", created_at: at, updated_at: at };
        yield* sql`INSERT INTO applications ${sql.insert({ id: 4, ...row })}`;
        yield* sql`
          INSERT INTO thread_state (application_id, pinned, snoozed_until) VALUES (4, 1, ${at})
        `;
      }),
    );
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const states = yield* sql`SELECT * FROM thread_state`;
      const searches = yield* sql`SELECT * FROM saved_searches`;
      return { states: plain(states), searches };
    });
    const after = layerOf(folder, { ...EARLIER, "0024_saved_searches": savedSearches });
    assert.deepEqual(await run(after, read), {
      states: [
        {
          application_id: 4,
          pinned: 1,
          snoozed_until: at,
          settled_at: null,
          unsettled_at: null,
          search_id: null,
        },
      ],
      searches: [],
    });
  }));

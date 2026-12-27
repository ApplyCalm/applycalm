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
import savedSearches from "../../src/migrations/0024_saved_searches.ts";
import jobLooks from "../../src/migrations/0043_job_looks.ts";
import lookPages from "../../src/migrations/0044_look_pages.ts";
import listEnds from "../../src/migrations/0045_list_ends.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0001_profile": profile,
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0011_thread_state": threadState,
  "0024_saved_searches": savedSearches,
  "0043_job_looks": jobLooks,
  "0044_look_pages": lookPages,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

void test("a list from before keeps its count and its sites are asked about again, and says nothing of what stands after it", () =>
  inFolder(async (folder) => {
    await run(
      layerOf(folder, EARLIER),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`INSERT INTO saved_searches (id, name, position) VALUES (3, 'Maps', 1)`;
        yield* sql`
          INSERT INTO job_looks (search_id, wishes_json, filters_json, stage, found, left_on_page)
          VALUES (3, '[]', '[]', 'done', 12, 4)
        `;
        yield* sql`
          INSERT INTO list_sites (host, agreed_at) VALUES ('jobs.example.com', '2026-12-27')
        `;
      }),
    );
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const looks = yield* sql`
        SELECT found, left_on_page, pages_read, goes_on, page_read FROM job_looks
      `;
      return { looks: plain(looks), sites: plain(yield* sql`SELECT host FROM list_sites`) };
    });
    const after = layerOf(folder, { ...EARLIER, "0045_list_ends": listEnds });
    assert.deepEqual(await run(after, read), {
      looks: [{ found: 12, left_on_page: 4, pages_read: 1, goes_on: null, page_read: 0 }],
      // Their yes was for one page alone.
      sites: [],
    });
  }));

import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import savedSearches from "../../src/migrations/0024_saved_searches.ts";
import followedEmployers from "../../src/migrations/0030_followed_employers.ts";
import jobLooks from "../../src/migrations/0043_job_looks.ts";
import followedList from "../../src/migrations/0048_followed_list.ts";
import threadState from "../../src/migrations/0011_thread_state.ts";
import applications from "../../src/migrations/0006_applications.ts";
import cvs from "../../src/migrations/0005_cvs.ts";
import profile from "../../src/migrations/0001_profile.ts";
import { keyOf } from "../../src/job-standing.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0001_profile": profile,
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0011_thread_state": threadState,
  "0024_saved_searches": savedSearches,
  "0030_followed_employers": followedEmployers,
  "0043_job_looks": jobLooks,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

void test("jobs found before have no words, and no list from before takes those of employers", () =>
  inFolder(async (folder) => {
    await run(
      layerOf(folder, EARLIER),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`INSERT INTO saved_searches (id, name, position) VALUES (1, 'Maps', 1)`;
        yield* sql`
          INSERT INTO job_looks (search_id, wishes_json, filters_json, stage)
          VALUES (1, '[]', '[]', 'done')
        `;
        yield* sql`
          INSERT INTO followed_employers (id, system, board, name, due_at)
          VALUES (1, 'lever', 'Kestrel-Maps', 'Kestrel Maps', '2026-12-28T09:00:00.000Z')
        `;
        yield* sql`
          INSERT INTO employer_jobs (employer_id, job, title, place, found_at, state)
          VALUES (1, 'k-1', 'Map Editor', 'Berlin', '2026-12-28T09:00:00.000Z', 'new'),
            (1, 'k-2', 'Map Tester', 'Leeds', '2026-12-28T09:00:00.000Z', 'dismissed'),
            (1, 'k-3', 'Map Painter', 'York', '2026-12-28T09:00:00.000Z', 'started'),
            (1, 'k-4', 'Map Seller', 'York', '2026-12-28T09:00:00.000Z', 'known')
        `;
      }),
    );
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const jobs = yield* sql`SELECT job, state, words FROM employer_jobs`;
      const looks = yield* sql`SELECT search_id, follows FROM job_looks`;
      const refused = yield* sql`SELECT place FROM refused_jobs`;
      return { jobs: plain(jobs), looks: plain(looks), refused: plain(refused) };
    });
    const after = layerOf(folder, { ...EARLIER, "0048_followed_list": followedList });
    assert.deepEqual(await run(after, read), {
      jobs: [
        { job: "k-1", state: "new", words: "" },
        { job: "k-2", state: "new", words: "" },
        // Its application tells that it is started.
        { job: "k-3", state: "new", words: "" },
        { job: "k-4", state: "known", words: "" },
      ],
      looks: [{ search_id: 1, follows: 0 }],
      // The one they dismissed stays so, by the one name a job has everywhere.
      refused: [{ place: keyOf({ system: "lever", board: "kestrel-maps", job: "k-2" }) }],
    });
  }));

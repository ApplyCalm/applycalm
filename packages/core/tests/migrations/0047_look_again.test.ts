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
import lookAgain from "../../src/migrations/0047_look_again.ts";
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
  "0045_list_ends": listEnds,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

void test("a list from before can be looked at again where its first page is known, and none of its jobs is new", () =>
  inFolder(async (folder) => {
    const look = {
      wishes_json: "[]",
      filters_json: "[]",
      stage: "done",
      page_title: "",
      profile: "work",
      looked_at: "2026-12-27T09:00:00.000Z",
      on_page: 1,
    };
    const list = "https://jobs.example.com/search";
    await run(
      layerOf(folder, EARLIER),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        for (const id of [1, 2, 3, 4])
          yield* sql`INSERT INTO saved_searches (id, name, position) VALUES (${id}, 'Maps', ${id})`;
        const rows = [
          { search_id: 1, page_url: list },
          // It went on to its third page, and where it began is not known.
          { search_id: 2, page_url: `${list}?page=3`, pages_read: 3 },
          // A page with no list, and a search that read none.
          { search_id: 3, page_url: list, on_page: 0 },
          { search_id: 4, page_url: null, looked_at: null, on_page: 0 },
        ];
        for (const row of rows)
          yield* sql`INSERT INTO job_looks ${sql.insert({ pages_read: 1, ...look, ...row })}`;
        yield* sql`
          INSERT INTO found_jobs
            (search_id, address, title, company, place, pay, words, wishes_json, facts_json)
          VALUES (1, 'https://jobs.example.com/1', 'Map editor', '', '', '', '', '{}', '[]')
        `;
      }),
    );
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const pages =
        yield* sql`SELECT search_id, address, title, jobs, own, profile FROM look_pages`;
      const looks = yield* sql`SELECT search_id, page_id, seen_at, again_of FROM job_looks`;
      const jobs = yield* sql`SELECT found_at, said_no_at FROM found_jobs`;
      return { pages: plain(pages), looks: plain(looks), jobs: plain(jobs) };
    });
    const after = layerOf(folder, { ...EARLIER, "0047_look_again": lookAgain });
    const none = { page_id: null, seen_at: null, again_of: null };
    assert.deepEqual(await run(after, read), {
      pages: [{ search_id: 1, address: list, title: list, jobs: 1, own: 1, profile: "work" }],
      looks: [
        { ...none, search_id: 1, page_id: 1 },
        { ...none, search_id: 2 },
        { ...none, search_id: 3 },
        { ...none, search_id: 4 },
      ],
      jobs: [{ found_at: "", said_no_at: null }],
    });
  }));

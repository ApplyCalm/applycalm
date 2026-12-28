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
const rows = [
  { search_id: 1, page_url: list },
  // It went on to its third page, and where it began is not known.
  { search_id: 2, page_url: `${list}?page=3`, pages_read: 3 },
  // A page with no list, and a search that read none.
  { search_id: 3, page_url: list, on_page: 0 },
  { search_id: 4, page_url: null, looked_at: null, on_page: 0 },
  // A web search listed its page once it had been read.
  { search_id: 5, page_url: list },
];

/** The searches as the app before the look again kept them. */
const before = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  for (const { search_id: id } of rows)
    yield* sql`INSERT INTO saved_searches (id, name, position) VALUES (${id}, 'Maps', ${id})`;
  for (const row of rows)
    yield* sql`INSERT INTO job_looks ${sql.insert({ pages_read: 1, ...look, ...row })}`;
  yield* sql`
    INSERT INTO look_pages (search_id, address, title, why)
    VALUES (5, ${list}, 'Map jobs', 'Lists map jobs'), (2, ${`${list}?page=3`}, 'More', '')
  `;
  yield* sql`
    INSERT INTO found_jobs
      (search_id, address, title, company, place, pay, words, wishes_json, facts_json)
    VALUES (1, 'https://jobs.example.com/1', 'Map editor', '', '', '', '', '{}', '[]')
  `;
});

void test("a list from before can be looked at again where its first page is known, and none of its jobs is new", () =>
  inFolder(async (folder) => {
    await run(layerOf(folder, EARLIER), before);
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const pages = yield* sql`
        SELECT id, search_id, title, read_at IS NOT NULL AS was_read, jobs, own, profile
        FROM look_pages ORDER BY id
      `;
      const looks = yield* sql`SELECT search_id, page_id, seen_at, again_of FROM job_looks`;
      const jobs = yield* sql`SELECT found_at, said_no_at FROM found_jobs`;
      return { pages: plain(pages), looks: plain(looks), jobs: plain(jobs) };
    });
    const after = layerOf(folder, { ...EARLIER, "0047_look_again": lookAgain });
    const read1 = { was_read: 1, jobs: 1, profile: "work" };
    const none = { page_id: null, seen_at: null, again_of: null };
    assert.deepEqual(await run(after, read), {
      pages: [
        // It stays the web search's page, in its own row.
        { ...read1, id: 1, search_id: 5, title: "Map jobs", own: 0 },
        {
          ...read1,
          id: 2,
          search_id: 2,
          title: "More",
          own: 0,
          was_read: 0,
          jobs: null,
          profile: null,
        },
        { ...read1, id: 3, search_id: 1, title: list, own: 1 },
      ],
      looks: [
        { ...none, search_id: 1, page_id: 3 },
        { ...none, search_id: 2 },
        { ...none, search_id: 3 },
        { ...none, search_id: 4 },
        { ...none, search_id: 5, page_id: 1 },
      ],
      jobs: [{ found_at: "", said_no_at: null }],
    });
  }));

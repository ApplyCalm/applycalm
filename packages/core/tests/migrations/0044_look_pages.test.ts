import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import profile from "../../src/migrations/0001_profile.ts";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import threadState from "../../src/migrations/0011_thread_state.ts";
import savedSearches from "../../src/migrations/0024_saved_searches.ts";
import jobLooks from "../../src/migrations/0043_job_looks.ts";
import lookPages from "../../src/migrations/0044_look_pages.ts";
import { layerOf } from "./layer.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0001_profile": profile,
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0011_thread_state": threadState,
  "0024_saved_searches": savedSearches,
  "0043_job_looks": jobLooks,
};

void test("a look from before keeps its page and stage, and has searched for none", () =>
  inFolder(async (folder) => {
    await run(
      layerOf(folder, EARLIER),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`INSERT INTO saved_searches (id, name, position) VALUES (3, 'Maps', 1)`;
        yield* sql`
          INSERT INTO job_looks (search_id, wishes_json, filters_json, stage, page_url)
          VALUES (3, '[]', '[]', 'done', 'https://jobs.example.com/')
        `;
      }),
    );
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return {
        looks: plain(
          yield* sql`SELECT stage, page_url, searched, page_id, searched_for, searched_at FROM job_looks`,
        ),
        pages: yield* sql`SELECT * FROM look_pages`,
      };
    });
    const after = layerOf(folder, { ...EARLIER, "0044_look_pages": lookPages });
    assert.deepEqual(await run(after, read), {
      looks: [
        {
          stage: "done",
          page_url: "https://jobs.example.com/",
          searched: 0,
          page_id: null,
          searched_for: null,
          searched_at: null,
        },
      ],
      pages: [],
    });
  }));

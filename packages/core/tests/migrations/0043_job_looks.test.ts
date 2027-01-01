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
import { layerOf } from "./layer.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0001_profile": profile,
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0011_thread_state": threadState,
  "0024_saved_searches": savedSearches,
};

void test("a job search from before stays as it was, with no list, site or job chosen", () =>
  inFolder(async (folder) => {
    await run(
      layerOf(folder, EARLIER),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`INSERT INTO saved_searches (id, name, position) VALUES (3, 'Maps', 1)`;
      }),
    );
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return {
        searches: plain(yield* sql`SELECT id, name FROM saved_searches`),
        looks: yield* sql`SELECT * FROM job_looks`,
        jobs: yield* sql`SELECT * FROM found_jobs`,
        sites: yield* sql`SELECT * FROM list_sites`,
        chosen: yield* sql`SELECT * FROM chosen_jobs`,
      };
    });
    const after = layerOf(folder, { ...EARLIER, "0043_job_looks": jobLooks });
    assert.deepEqual(await run(after, read), {
      searches: [{ id: 3, name: "Maps" }],
      looks: [],
      jobs: [],
      sites: [],
      chosen: [],
    });
  }));

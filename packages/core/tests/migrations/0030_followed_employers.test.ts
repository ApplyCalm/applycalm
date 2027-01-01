import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import profile from "../../src/migrations/0001_profile.ts";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import followedEmployers from "../../src/migrations/0030_followed_employers.ts";
import { layerOf } from "./layer.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0001_profile": profile,
  "0005_cvs": cvs,
  "0006_applications": applications,
};

void test("a workspace from before keeps its applications and follows no employer by itself", () =>
  inFolder(async (folder) => {
    const at = "2026-12-01T08:00:00.000Z";
    await run(
      layerOf(folder, EARLIER),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const row = { id: 4, status: "applied", created_at: at, updated_at: at };
        yield* sql`INSERT INTO applications ${sql.insert(row)}`;
      }),
    );
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const kept = plain(yield* sql`SELECT id, status FROM applications`);
      const employers = yield* sql`SELECT * FROM followed_employers`;
      return { kept, employers, jobs: yield* sql`SELECT * FROM employer_jobs` };
    });
    const after = layerOf(folder, { ...EARLIER, "0030_followed_employers": followedEmployers });
    assert.deepEqual(await run(after, read), {
      kept: [{ id: 4, status: "applied" }],
      employers: [],
      jobs: [],
    });
  }));

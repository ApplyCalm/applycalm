import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import usage from "../../src/migrations/0041_usage.ts";
import { layerOf } from "./layer.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = { "0005_cvs": cvs, "0006_applications": applications };

// Made-up data only (AGENTS.md, rule 8).
const AT = "2026-12-01T08:00:00.000Z";
const kept = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO applications ${sql.insert({ id: 1, status: "in_progress", created_at: AT, updated_at: AT })}`;
});

void test("an application from before stays as it was, with nothing counted and 92 days to keep it", () =>
  inFolder(async (folder) => {
    await run(layerOf(folder, EARLIER), kept);
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return [
        plain(yield* sql`SELECT id, status FROM applications`),
        plain(yield* sql`SELECT days FROM usage_keeping`),
        plain(yield* sql`SELECT * FROM usage_counts`),
      ];
    });
    const after = layerOf(folder, { ...EARLIER, "0041_usage": usage });
    assert.deepEqual(await run(after, read), [
      [{ id: 1, status: "in_progress" }],
      [{ days: 92 }],
      [],
    ]);
  }));

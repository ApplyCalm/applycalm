import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import profile from "../../src/migrations/0001_profile.ts";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import followUps from "../../src/migrations/0028_follow_ups.ts";
import { layerOf } from "./layer.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0001_profile": profile,
  "0005_cvs": cvs,
  "0006_applications": applications,
};

void test("an application sent before the update stays Applied and gets no reminder by itself", () =>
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
      return { kept, reminders: yield* sql`SELECT * FROM follow_ups` };
    });
    const after = layerOf(folder, { ...EARLIER, "0028_follow_ups": followUps });
    assert.deepEqual(await run(after, read), {
      kept: [{ id: 4, status: "applied" }],
      reminders: [],
    });
  }));

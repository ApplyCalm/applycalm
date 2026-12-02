// Removing an entry of the profile, as the owner chose on 2026-12-02: a job's entries go with it,
// and each CV that showed a removed entry loses it, so no CV names an entry the profile lacks.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { listCvs, updateCv } from "./cvs.ts";
import { EntryNotFound } from "./profile.ts";

/** Removes the entry with this id, and the entries saved under it when it is a job. */
export const removeEntry = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const removing = Effect.gen(function* () {
      const found = yield* sql<{ id: number }>`
        SELECT id FROM experience_items WHERE id = ${id} OR role_id = ${id}
      `;
      if (!found.some((row) => row.id === id)) yield* new EntryNotFound({ id });
      const gone = new Set(found.map((row) => row.id));
      for (const cv of yield* listCvs) {
        const kept = cv.entryIds.filter((entry) => !gone.has(entry));
        if (kept.length < cv.entryIds.length) {
          const { id: cvId, lastUsedAt: _used, updatedAt: _updated, ...rest } = cv;
          yield* updateCv(cvId, { ...rest, entryIds: kept });
        }
      }
      // The entries go before their job, whose id they hold.
      yield* sql`DELETE FROM experience_items WHERE role_id = ${id}`;
      yield* sql`DELETE FROM experience_items WHERE id = ${id}`;
    });
    yield* sql.withTransaction(removing);
  });

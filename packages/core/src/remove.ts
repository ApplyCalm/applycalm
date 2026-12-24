// Removing an entry of the profile, as the owner chose on 2026-12-02: a job's entries go with it,
// and each CV that showed a removed entry loses it, so no CV names an entry the profile lacks.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { dropFromCvs, dropGoneSkills, everyCv } from "./cvs.ts";
import { markMessages } from "./mention-marks.ts";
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
      const ids = found.map((row) => row.id);
      yield* dropFromCvs(yield* everyCv, new Set(ids));
      // The entries go before their job, whose id they hold.
      yield* sql`DELETE FROM experience_items WHERE role_id = ${id}`;
      yield* sql`DELETE FROM experience_items WHERE id = ${id}`;
      // A new entry never takes the number a message still names (addEntry). Applications share it.
      yield* sql`UPDATE deleted_applications SET last_id = MAX(last_id, ${Math.max(...ids)})`;
      yield* markMessages;
      yield* dropGoneSkills;
    });
    yield* sql.withTransaction(removing);
  });

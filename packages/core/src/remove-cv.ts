// Removing a CV the person no longer wants. The applications that used it stay as they are.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { CvNotFound } from "./cvs.ts";

/**
 * Removes the CV with this id. One an application names is only marked, so an application at work
 * goes on with it and a record keeps its name. Each removed CV that none names is deleted.
 */
export const removeCv = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const removing = Effect.gen(function* () {
      const marked = yield* sql<{ id: number }>`
        UPDATE cvs SET removed_at = ${at} WHERE id = ${id} AND removed_at IS NULL RETURNING id
      `;
      if (marked.length === 0) yield* new CvNotFound({ id });
      yield* sql`
        DELETE FROM cvs WHERE removed_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM applications WHERE applications.cv_id = cvs.id)
          AND NOT EXISTS (
            SELECT 1 FROM agent_runs, json_each(agent_runs.events_json) AS event
            WHERE json_extract(event.value, '$.cv') = cvs.id
          )
      `;
    });
    yield* sql.withTransaction(removing);
  });

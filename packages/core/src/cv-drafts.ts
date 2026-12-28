// What a CV built with the agent holds before the person saves it, so a closed app loses none of it
// (ARCHITECTURE §7, step 1). The app reads and writes each part as text of its own.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";

/** `build`: the pages read, the questions and the answers. `import`: what the review shows. */
export type DraftPart = "build" | "import";

/** The text kept for `part`, or undefined with none. */
export const draftOf = (part: DraftPart) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ readonly body: string }>`
      SELECT body FROM cv_drafts WHERE part = ${part}
    `;
    return rows[0]?.body;
  });

/** Keeps `body` for `part` in the place of what it had, or nothing any more when it is undefined. */
export const keepDraft = (part: DraftPart, body: string | undefined) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    if (body === undefined) {
      yield* sql`DELETE FROM cv_drafts WHERE part = ${part}`;
      return;
    }
    const row = { part, body, kept_at: new Date(yield* Clock.currentTimeMillis).toISOString() };
    yield* sql`
      INSERT INTO cv_drafts ${sql.insert(row)}
      ON CONFLICT (part) DO UPDATE SET body = excluded.body, kept_at = excluded.kept_at
    `;
  });

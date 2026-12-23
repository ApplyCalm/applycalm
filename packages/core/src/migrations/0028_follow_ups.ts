// Follow-up reminders: the day the person wants to ask about an application they sent (ROADMAP,
// Phase 5). Applications sent before this start with none.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  // `due_on` is a day of the calendar on the person's wall, so no change of time zone moves it.
  yield* sql`
    CREATE TABLE follow_ups (
      application_id INTEGER PRIMARY KEY REFERENCES applications (id),
      due_on TEXT NOT NULL,
      told INTEGER NOT NULL DEFAULT 0
    )
  `;
});

// Each work entry keeps the id of the job it was saved under, so two jobs at one company keep
// their own entries, as the owner chose on 2026-12-02. An older entry joins the latest job at its
// company, the rule the profile screen used before.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    ALTER TABLE experience_items ADD COLUMN role_id INTEGER REFERENCES experience_items (id)
  `;
  yield* sql`
    UPDATE experience_items SET role_id = (
      SELECT role.id FROM experience_items AS role
      WHERE role.type = 'role' AND role.org = experience_items.org
      ORDER BY role.start_date IS NULL, role.start_date DESC, role.id
      LIMIT 1
    )
    WHERE type IN ('project', 'achievement')
  `;
});

// The agent's runs of an application, and the sites the person confirmed as the employer's, with
// the columns of ARCHITECTURE §6.2.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE agent_runs (
      id INTEGER PRIMARY KEY,
      application_id INTEGER NOT NULL REFERENCES applications (id),
      harness_id TEXT NOT NULL,
      model_label TEXT,
      parent_run_id INTEGER REFERENCES agent_runs (id),
      state TEXT NOT NULL CHECK (state IN ('working', 'ended', 'failed')),
      pause_reason TEXT,
      events_json TEXT NOT NULL,
      handover_brief_json TEXT,
      started_at TEXT NOT NULL,
      ended_at TEXT
    )
  `;
  yield* sql`
    CREATE TABLE confirmed_sites (
      id INTEGER PRIMARY KEY,
      application_id INTEGER NOT NULL REFERENCES applications (id),
      domain TEXT NOT NULL,
      confirmed_at TEXT NOT NULL,
      UNIQUE (application_id, domain)
    )
  `;
});

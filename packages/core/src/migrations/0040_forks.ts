// Applications for one job that a person keeps side by side, to try another CV (forks.ts). `family`
// is the first one's number, which stays when that one is deleted. `known_sent_json` holds which of
// the others the person knew were sent as they went on, and `sent_gone` whether one that is deleted
// was, which "gone" stands for in `known_sent_json`.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE forks (
      application_id INTEGER PRIMARY KEY REFERENCES applications (id),
      family INTEGER NOT NULL,
      came_from INTEGER REFERENCES applications (id),
      form_asked INTEGER NOT NULL DEFAULT 0,
      known_sent_json TEXT NOT NULL DEFAULT '{}',
      sent_gone TEXT
    )
  `;
});

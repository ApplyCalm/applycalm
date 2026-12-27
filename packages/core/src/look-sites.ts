// The sites whose lists of jobs the person let the agent read (ARCHITECTURE §6.6).
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";

/** Whether the person let the agent read lists of jobs on `host`. */
export const siteAgreed = (host: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return (yield* sql`SELECT host FROM list_sites WHERE host = ${host}`).length > 0;
  });

/** The sites whose lists the person let the agent read, the last one first. */
export const listSites = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly host: string }>`
    SELECT host FROM list_sites ORDER BY agreed_at DESC, host
  `;
  return rows.map(({ host }) => host);
});

export const forgetSite = (host: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM list_sites WHERE host = ${host}`;
  });

export const agreeToSite = (host: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const row = { host, agreed_at: new Date(yield* Clock.currentTimeMillis).toISOString() };
    yield* sql`INSERT INTO list_sites ${sql.insert(row)} ON CONFLICT (host) DO NOTHING`;
  });

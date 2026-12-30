// The page the agent works on for each application, by which the waiting line keeps two agents off
// one website (T3_FEATURES §2).
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const Row = Schema.Struct({
  id: Schema.Int,
  job: Schema.NullOr(Schema.String),
  form: Schema.NullOr(Schema.String),
  /** The hosts the person confirmed for it. */
  confirmed: Schema.fromJsonString(Schema.Array(Schema.String)),
});

/**
 * The address of the form of each of `applications` once the person confirmed its site, and of its
 * job until then. One still searched for by its words has none.
 */
export const workPages = (applications: readonly number[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = SqlSchema.findAll({
      Request: Schema.Void,
      Result: Row,
      execute: () => sql`
        SELECT id, source_url AS job, apply_url AS form, (
          SELECT json_group_array(domain) FROM confirmed_sites WHERE application_id = a.id
        ) AS confirmed
        FROM applications a WHERE ${sql.in("id", applications)}
      `,
    });
    const pages = new Map<number, string>();
    for (const { id, job, form, confirmed } of applications.length === 0 ? [] : yield* rows()) {
      const stands = form !== null && confirmed.includes(URL.parse(form)?.hostname ?? "");
      const page = stands ? form : job;
      if (page !== null) pages.set(id, page);
    }
    return pages;
  });

// The person's applications, one for each job (ARCHITECTURE §6.2; PRD, Journey B).
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

/** Where an application stands, as the PRD's Applications screen names the statuses. */
export const ApplicationStatus = Schema.Literals([
  "inbox",
  "in_progress",
  "needs_you",
  "ready",
  "applied",
  "interview",
  "offer",
  "archived",
]);
export type ApplicationStatus = typeof ApplicationStatus.Type;

/** How the person applies: on the employer's site, through a job board only, or by email. */
export const ApplicationRoute = Schema.Literals(["employer_site", "board_only", "email"]);

/** A new application: the job as far as it is known, and where it starts. */
export const NewApplication = Schema.Struct({
  /** Empty until the agent reads the job. */
  company: Schema.NullOr(Schema.String),
  roleTitle: Schema.NullOr(Schema.String),
  location: Schema.NullOr(Schema.String),
  /** The link the person gave, if they gave one. */
  sourceUrl: Schema.NullOr(Schema.String),
  status: ApplicationStatus,
});
export type NewApplication = typeof NewApplication.Type;

/** What the Applications list shows of an application. */
export const StoredApplication = Schema.Struct({
  id: Schema.Int,
  ...NewApplication.fields,
  /** Empty until the agent finds the way to apply. */
  route: Schema.NullOr(ApplicationRoute),
  postingState: Schema.Literals(["open", "closed", "unchecked"]),
  postingClosedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  /** Set by every change to the application. */
  updatedAt: Schema.String,
});
export type StoredApplication = typeof StoredApplication.Type;

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** Keeps a new application, last changed now, and answers with its id. */
export const addApplication = (application: NewApplication) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const add = SqlSchema.findOne({
      Request: NewApplication,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (row) => sql`
        INSERT INTO applications ${sql.insert({
          company: row.company,
          role_title: row.roleTitle,
          location: row.location,
          source_url: row.sourceUrl,
          status: row.status,
          created_at: at,
          updated_at: at,
        })} RETURNING id
      `,
    });
    return (yield* add(application)).id;
  });

/** Every application, the one changed last first. */
export const listApplications = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: StoredApplication,
    execute: () => sql`
      SELECT id, company, role_title AS roleTitle, location, source_url AS sourceUrl, status,
        route, posting_state AS postingState, posting_closed_at AS postingClosedAt,
        created_at AS createdAt, updated_at AS updatedAt
      FROM applications
      ORDER BY updated_at DESC, id DESC
    `,
  });
  return yield* findAll(undefined);
});

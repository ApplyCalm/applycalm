// The browser profile the person gave each application (ARCHITECTURE §4.1). One with no row is in
// the default profile.
import { Effect } from "effect";
import { SqlClient, type Statement } from "effect/sql";
import { AT_WORK, statusOf } from "./applications.ts";

/** The profile of each application that has one of its own. */
export const applicationProfiles = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ application: number; profile: string }>`
    SELECT application_id AS application, profile FROM application_profiles
  `;
  return new Map(rows.map(({ application, profile }) => [application, profile]));
});

/** Gives application `application` the profile `profile`, in place of the one it had. */
export const giveProfile = (application: number, profile: string) =>
  Effect.gen(function* () {
    yield* statusOf(application);
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO application_profiles (application_id, profile) VALUES (${application}, ${profile})
      ON CONFLICT(application_id) DO UPDATE SET profile = excluded.profile
    `;
  });

/** Runs `adding`, which makes an application, and gives it the profile `profile`, or neither. */
export const addedIn = <E, R>(profile: string, adding: Effect.Effect<number, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.withTransaction(
      Effect.tap(adding, (application) => giveProfile(application, profile)),
    );
  });

/**
 * Gives every application in the default profile a row that names it, `profile`, as another becomes
 * the default. One whose own is none of `known`, those there are, was in the default too.
 */
export const keepDefault = (profile: string, known: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      yield* sql`
        UPDATE application_profiles SET profile = ${profile}
        WHERE NOT ${sql.in("profile", known)}
      `;
      yield* sql`
        INSERT INTO application_profiles (application_id, profile)
        SELECT id, ${profile} FROM applications WHERE true
        ON CONFLICT(application_id) DO NOTHING
      `;
    });
    yield* sql.withTransaction(keeping);
  });

/** Leaves the applications of `profile`, which the person removed, in the default profile. */
export const forgetProfile = (profile: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM application_profiles WHERE profile = ${profile}`;
  });

/** An application as the person knows it: by the name they gave it, or its job's. */
export interface NamedApplication {
  readonly id: number;
  readonly name: string | null;
  readonly company: string | null;
  readonly roleTitle: string | null;
}

/** The applications `which` picks, the one changed last first. */
const namedWhere = (which: (sql: SqlClient.SqlClient) => Statement.Fragment) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql<NamedApplication>`
      SELECT a.id, s.name, a.company, a.role_title AS roleTitle
      FROM applications a LEFT JOIN thread_state s ON s.application_id = a.id
      WHERE ${which(sql)} ORDER BY a.updated_at DESC, a.id DESC
    `;
  });

/** Every application at work. */
export const applicationsAtWork = namedWhere((sql) => sql.in("a.status", AT_WORK));

/** The applications `ids`, at work or not. */
export const applicationsNamed = (ids: readonly number[]) =>
  namedWhere((sql) => sql.in("a.id", ids));

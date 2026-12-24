// The person's profile and its entries: the facts every CV line and answer must cite (PRD).
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const Lines = Schema.Array(Schema.String);
const LinesJson = Schema.fromJsonString(Lines);

/** A year, or a year and a month, such as 2023 or 2023-04. */
const Month = Schema.String.check(Schema.isPattern(/^\d{4}(-(0[1-9]|1[0-2]))?$/));

export const Profile = Schema.Struct({
  fullName: Schema.String,
  /** One line under the name, such as the work the person wants. */
  headline: Schema.NullOr(Schema.String),
  /** How long the person must give before they can start, in their words. */
  notice: Schema.NullOr(Schema.String),
  languages: Lines,
  email: Schema.NullOr(Schema.String),
  phone: Schema.NullOr(Schema.String),
  location: Schema.NullOr(Schema.String),
  links: Lines,
  /** One line for each country, in the person's words. */
  workAuthorization: Lines,
  preferences: Schema.Record(Schema.String, Schema.String),
});
export type Profile = typeof Profile.Type;

export const StoredProfile = Schema.Struct({ ...Profile.fields, updatedAt: Schema.String });
export type StoredProfile = typeof StoredProfile.Type;

const ProfileRow = Schema.Struct({
  ...StoredProfile.fields,
  links: LinesJson,
  workAuthorization: LinesJson,
  languages: LinesJson,
  preferences: Schema.fromJsonString(Profile.fields.preferences),
});

export const Entry = Schema.Struct({
  type: Schema.Literals(["role", "project", "education", "certification", "achievement"]),
  org: Schema.String,
  title: Schema.String,
  startDate: Schema.NullOr(Month),
  /** No end date: the person is still there, or the entry has no date. One date is the end. */
  endDate: Schema.NullOr(Month),
  bullets: Lines,
  skills: Lines,
  /** The person lets the agent cite this entry in a tailored CV. */
  useInCvs: Schema.Boolean,
  /** The job a project or an achievement was saved under, or null for any other entry. */
  roleId: Schema.NullOr(Schema.Int),
});
export type Entry = typeof Entry.Type;

export const StoredEntry = Schema.Struct({ id: Schema.Int, ...Entry.fields });
export type StoredEntry = typeof StoredEntry.Type;

const EntryRow = Schema.Struct({
  ...StoredEntry.fields,
  bullets: LinesJson,
  skills: LinesJson,
  useInCvs: Schema.BooleanFromBit,
});
const NewEntryRow = EntryRow.mapFields(({ id: _id, ...fields }) => fields);

/** Saves the one profile, in place of the one saved before, with the time it was saved. */
export const saveProfile = (profile: Profile) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const updatedAt = new Date(yield* Clock.currentTimeMillis).toISOString();
    const save = SqlSchema.void({
      Request: ProfileRow,
      execute: (row) => sql`
        INSERT INTO candidate_profile ${sql.insert({
          id: 1,
          full_name: row.fullName,
          email: row.email,
          phone: row.phone,
          location: row.location,
          links_json: row.links,
          work_auth_json: row.workAuthorization,
          preferences_json: row.preferences,
          updated_at: row.updatedAt,
          headline: row.headline,
          notice: row.notice,
          languages_json: row.languages,
        })}
        ON CONFLICT (id) DO UPDATE SET
          full_name = excluded.full_name,
          email = excluded.email,
          phone = excluded.phone,
          location = excluded.location,
          links_json = excluded.links_json,
          work_auth_json = excluded.work_auth_json,
          preferences_json = excluded.preferences_json,
          updated_at = excluded.updated_at,
          headline = excluded.headline,
          notice = excluded.notice,
          languages_json = excluded.languages_json
      `,
    });
    yield* save({ ...profile, updatedAt });
  });

/** The saved profile, or undefined before the person saves one. */
export const loadProfile = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const find = SqlSchema.findOneOption({
    Request: Schema.Void,
    Result: ProfileRow,
    execute: () => sql`
      SELECT full_name AS fullName, email, phone, location, links_json AS links,
        work_auth_json AS workAuthorization, preferences_json AS preferences,
        updated_at AS updatedAt, headline, notice, languages_json AS languages
      FROM candidate_profile
    `,
  });
  return Option.getOrUndefined(yield* find(undefined));
});

/** Keeps one entry, and answers with its id, which none had before (remove.ts). */
export const addEntry = (entry: Entry) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const add = SqlSchema.findOne({
      Request: NewEntryRow,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (row) => sql`
        INSERT INTO experience_items
          (id, type, org, title, start_date, end_date, verified_bullets_json, skills_json,
            use_in_cvs, role_id)
        SELECT 1 + MAX(last_id, (SELECT COALESCE(MAX(id), 0) FROM experience_items)),
          ${row.type}, ${row.org}, ${row.title}, ${row.startDate}, ${row.endDate},
          ${row.bullets}, ${row.skills}, ${row.useInCvs}, ${row.roleId}
        FROM deleted_applications
        RETURNING id
      `,
    });
    return (yield* add(entry)).id;
  });

export class EntryNotFound extends Data.TaggedError("EntryNotFound")<{ readonly id: number }> {}

/** Changes the entry with this id in place, or fails when there is none. */
export const updateEntry = (id: number, entry: Entry) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const update = SqlSchema.findOneOption({
      Request: EntryRow,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (row) => sql`
        UPDATE experience_items SET ${sql.update({
          type: row.type,
          org: row.org,
          title: row.title,
          start_date: row.startDate,
          end_date: row.endDate,
          verified_bullets_json: row.bullets,
          skills_json: row.skills,
          use_in_cvs: row.useInCvs,
          role_id: row.roleId,
        })}
        WHERE id = ${row.id}
        RETURNING id
      `,
    });
    // The id the caller names wins over any id the entry carries.
    const updated = yield* update({ ...entry, id });
    if (Option.isNone(updated)) yield* new EntryNotFound({ id });
  });

/**
 * Every entry, the latest start first, and those with no date last. An entry with one date keeps
 * it as its end (ARCHITECTURE §6.2), so it starts there too, and a year alone starts in January,
 * as the import places it (`cv-import-jobs.ts`).
 */
export const listEntries = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: EntryRow,
    execute: () => sql`
      SELECT id, type, org, title, start_date AS startDate, end_date AS endDate,
        verified_bullets_json AS bullets, skills_json AS skills, use_in_cvs AS useInCvs,
        role_id AS roleId
      FROM experience_items
      ORDER BY COALESCE(start_date, end_date) IS NULL,
        substr(COALESCE(start_date, end_date) || '-01', 1, 7) DESC, id
    `,
  });
  return yield* findAll(undefined);
});

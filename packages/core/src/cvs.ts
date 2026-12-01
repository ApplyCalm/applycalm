// The person's CVs. Each one is built on the one profile and shows some of its entries, in its own
// order (ARCHITECTURE §6.2, §7).
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { EntryNotFound } from "./profile.ts";

export const Cv = Schema.Struct({
  name: Schema.String,
  /** The language the CV is written in, such as en or ar. */
  language: Schema.String,
  /** The line under the person's name. */
  title: Schema.String,
  summary: Schema.String,
  /** The profile entries it shows, in its order. */
  entryIds: Schema.Array(Schema.Int),
  template: Schema.String,
});
export type Cv = typeof Cv.Type;

export const StoredCv = Schema.Struct({
  id: Schema.Int,
  ...Cv.fields,
  /** When an application last used it, or null before any did. */
  lastUsedAt: Schema.NullOr(Schema.String),
  updatedAt: Schema.String,
});
export type StoredCv = typeof StoredCv.Type;

const CvRow = Schema.Struct({
  ...StoredCv.fields,
  entryIds: Schema.fromJsonString(Cv.fields.entryIds),
});
const SavedRow = CvRow.mapFields(({ id: _id, lastUsedAt: _used, ...fields }) => fields);

export class CvNotFound extends Data.TaggedError("CvNotFound")<{ readonly id: number }> {}

/** Fails with the first of `ids` that names no entry of the profile. */
const entriesExist = (ids: readonly number[]) =>
  Effect.gen(function* () {
    if (ids.length === 0) return;
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number }>`
      SELECT id FROM experience_items WHERE ${sql.in("id", ids)}
    `;
    const found = new Set(rows.map((row) => row.id));
    const missing = ids.find((id) => !found.has(id));
    if (missing !== undefined) yield* new EntryNotFound({ id: missing });
  });

const columns = (row: typeof SavedRow.Encoded) => ({
  name: row.name,
  language: row.language,
  title: row.title,
  summary: row.summary,
  entry_ids_json: row.entryIds,
  template: row.template,
  updated_at: row.updatedAt,
});

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** Keeps a new CV, and answers with its id. */
export const addCv = (cv: Cv) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* entriesExist(cv.entryIds);
    const add = SqlSchema.findOne({
      Request: SavedRow,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (row) => sql`INSERT INTO cvs ${sql.insert(columns(row))} RETURNING id`,
    });
    return (yield* add({ ...cv, updatedAt: yield* now })).id;
  });

/** Changes the CV with this id in place, with the time, or fails when there is none. */
export const updateCv = (id: number, cv: Cv) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* entriesExist(cv.entryIds);
    const update = SqlSchema.findOneOption({
      Request: SavedRow,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (row) => sql`
        UPDATE cvs SET ${sql.update(columns(row))} WHERE id = ${id} RETURNING id
      `,
    });
    const updated = yield* update({ ...cv, updatedAt: yield* now });
    if (Option.isNone(updated)) yield* new CvNotFound({ id });
  });

/** Every CV: the last used first, then those never used, the last changed first. */
export const listCvs = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: CvRow,
    execute: () => sql`
      SELECT id, name, language, title, summary, entry_ids_json AS entryIds, template,
        last_used_at AS lastUsedAt, updated_at AS updatedAt
      FROM cvs
      ORDER BY last_used_at IS NULL, last_used_at DESC, updated_at DESC, id DESC
    `,
  });
  return yield* findAll(undefined);
});

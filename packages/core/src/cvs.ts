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

/** What the agent's list of CVs is cut from, so what the agent has no use for stays out. */
export const StoredCv = Schema.Struct({
  id: Schema.Int,
  ...Cv.fields,
  /** When an application last used it, or null before any did. */
  lastUsedAt: Schema.NullOr(Schema.String),
  updatedAt: Schema.String,
});

/** The person's own order of a CV's skills, or empty while they follow its entries. */
const SkillOrder = Schema.Array(Schema.String);
interface Ordered {
  readonly skillOrder: typeof SkillOrder.Type;
}
export type StoredCv = typeof StoredCv.Type & Ordered;

const CvRow = Schema.Struct({
  ...StoredCv.fields,
  entryIds: Schema.fromJsonString(Cv.fields.entryIds),
  skillOrder: Schema.fromJsonString(SkillOrder),
});
const SavedRow = CvRow.mapFields(({ id: _id, lastUsedAt: _used, ...fields }) => fields);

export class CvNotFound extends Data.TaggedError("CvNotFound")<{ readonly id: number }> {}

/** A CV named an entry the person keeps out of CVs. */
export class EntryKeptOut extends Data.TaggedError("EntryKeptOut")<{ readonly id: number }> {}

/** A CV named one entry twice. */
export class EntryTwice extends Data.TaggedError("EntryTwice")<{ readonly id: number }> {}

const UseRow = Schema.Struct({ id: Schema.Int, useInCvs: Schema.BooleanFromBit });

/** Which of the entries with these ids, of which there is at least one, CVs may use. */
const useOf = (ids: readonly number[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findAll({
      Request: Schema.Void,
      Result: UseRow,
      execute: () => sql`
        SELECT id, use_in_cvs AS useInCvs FROM experience_items WHERE ${sql.in("id", ids)}
      `,
    });
    return yield* find(undefined);
  });

/**
 * Fails with the first of `ids` a CV may not show: one named twice, one the profile does not
 * hold, or one the person keeps out of CVs, as the owner chose on 2026-12-07. The caller's
 * transaction holds this check and the write together.
 */
const entriesFit = (ids: readonly number[]) =>
  Effect.gen(function* () {
    const twice = ids.find((id, at) => ids.indexOf(id) < at);
    if (twice !== undefined) yield* new EntryTwice({ id: twice });
    const rows = ids.length === 0 ? [] : yield* useOf(ids);
    const missing = ids.find((id) => !rows.some((row) => row.id === id));
    if (missing !== undefined) yield* new EntryNotFound({ id: missing });
    const keptOut = ids.find((id) => rows.some((row) => row.id === id && !row.useInCvs));
    if (keptOut !== undefined) yield* new EntryKeptOut({ id: keptOut });
  });

const columns = (row: typeof SavedRow.Encoded) => ({
  name: row.name,
  language: row.language,
  title: row.title,
  summary: row.summary,
  entry_ids_json: row.entryIds,
  skills_json: row.skillOrder,
  template: row.template,
  updated_at: row.updatedAt,
});

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** Keeps a new CV, and answers with its id, which no CV before it had. */
export const addCv = (cv: Cv) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* entriesFit(cv.entryIds);
    const add = SqlSchema.findOne({
      Request: SavedRow,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (row) => sql`
        INSERT INTO cvs (id, name, language, title, summary, entry_ids_json, skills_json, template,
          updated_at)
        SELECT 1 + MAX(last_id, (SELECT COALESCE(MAX(id), 0) FROM cvs)), ${row.name},
          ${row.language}, ${row.title}, ${row.summary}, ${row.entryIds}, ${row.skillOrder},
          ${row.template}, ${row.updatedAt}
        FROM deleted_cvs RETURNING id
      `,
    });
    return (yield* add({ ...cv, skillOrder: [], updatedAt: yield* now })).id;
  });

/** Changes the CV with this id in place, with the time, or fails when there is none. */
export const updateCv = (id: number, cv: Cv & Ordered) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* entriesFit(cv.entryIds);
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

const readCvs = (which: "saved" | "every") =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Void,
      Result: CvRow,
      execute: () => sql`
        SELECT id, name, language, title, summary, entry_ids_json AS entryIds,
          skills_json AS skillOrder, template, last_used_at AS lastUsedAt, updated_at AS updatedAt
        FROM cvs
        WHERE removed_at IS NULL OR ${which === "every" ? 1 : 0}
        ORDER BY last_used_at IS NULL, last_used_at DESC, updated_at DESC, id DESC
      `,
    });
    return yield* findAll(undefined);
  });

/** The person's CVs: the last used first, then those never used, the last changed first. */
export const listCvs = readCvs("saved");

/** The ids of the applications that name CV `id`. */
export const usersOfCv = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number }>`SELECT id FROM applications WHERE cv_id = ${id}`;
    return new Set(rows.map((row) => row.id));
  });

/**
 * The person's CVs and those they removed that an application still names (remove-cv.ts). Only what
 * reads the CV of one application takes these.
 */
export const everyCv = readCvs("every");

/**
 * Takes each skill no entry of its CV names any more out of the order the person gave that CV's
 * skills, so what they removed from the profile is not kept there. Run it after the change. It
 * groups both lists, as a CV may hold too many skills to compare each with each.
 */
export const dropGoneSkills = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    UPDATE cvs SET skills_json = (
      SELECT json_group_array(value ORDER BY place) FROM (
        SELECT value, min(place) AS place, max(named) AS named FROM (
          SELECT value, key AS place, 0 AS named FROM json_each(cvs.skills_json)
          UNION ALL
          SELECT skill.value, NULL, 1 FROM json_each(cvs.entry_ids_json) AS shown
          JOIN experience_items ON experience_items.id = shown.value
          JOIN json_each(experience_items.skills_json) AS skill
        )
        GROUP BY value
      )
      WHERE named = 1 AND place IS NOT NULL
    )
    WHERE skills_json <> '[]'
  `;
});

/** Only the supplied CVs may change. Keep their remaining entries in order. */
export const dropFromCvs = (cvs: readonly StoredCv[], gone: ReadonlySet<number>) =>
  Effect.gen(function* () {
    for (const cv of cvs) {
      const kept = cv.entryIds.filter((entry) => !gone.has(entry));
      if (kept.length < cv.entryIds.length) {
        const { id, lastUsedAt: _used, updatedAt: _updated, ...rest } = cv;
        yield* updateCv(id, { ...rest, entryIds: kept });
      }
    }
  });

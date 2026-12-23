// Keeping an entry of the profile out of CVs, as the owner chose on 2026-12-07: each CV that
// showed it stops showing it, once the person was told which CVs those are.
import { Data, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { dropFromCvs, dropGoneSkills, everyCv, listCvs, type StoredCv } from "./cvs.ts";
import { type Entry, updateEntry } from "./profile.ts";

/** The CVs named are not the ones that show the entry now. Nothing is changed. */
export class CvsNotNamed extends Data.TaggedError("CvsNotNamed")<{
  readonly showing: readonly number[];
}> {}

/**
 * Changes the entry with this id. A change that keeps it out of CVs takes it out of each CV that
 * shows it, and only when `named` are those CVs: the ones the person was told will change.
 */
export const changeEntry = (id: number, entry: Entry, named: readonly number[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const changing = Effect.gen(function* () {
      if (!entry.useInCvs) {
        const shows = (cv: StoredCv) => cv.entryIds.includes(id);
        const showing = (yield* listCvs).filter(shows).map((cv) => cv.id);
        const asNamed =
          showing.length === new Set(named).size && showing.every((cv) => named.includes(cv));
        if (!asNamed) return yield* new CvsNotNamed({ showing });
        // A removed CV loses the entry too, for the application that still uses it.
        const affected = (yield* everyCv).filter(shows);
        if (affected.length > 0) {
          // A second excluded entry would make the corrected CV fail validation.
          const excluded = yield* sql<{ id: number }>`
            SELECT id FROM experience_items WHERE use_in_cvs = 0
          `;
          yield* dropFromCvs(affected, new Set([id, ...excluded.map((row) => row.id)]));
        }
      }
      yield* updateEntry(id, entry);
      return yield* dropGoneSkills;
    });
    yield* sql.withTransaction(changing);
  });

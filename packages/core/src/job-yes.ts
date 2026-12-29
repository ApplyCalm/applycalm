// What the person's one yes to a job of a list chose for its application, before its whole posting
// was read (ARCHITECTURE §6.6 and §7, step 2): the CV, whether the agent adjusts it, and whether
// the application goes on by itself after a usage limit resets.
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { cvMark } from "./cv-fingerprint.ts";
import { originalOf } from "./cv-originals.ts";
import { CvNotFound, listCvs } from "./cvs.ts";
import { limitEnd } from "./limit-waits.ts";
import type { CvAsksAgain } from "./cv-asks-again.ts";
import { runsOf } from "./runs.ts";

export interface JobYes {
  readonly cv: number;
  /** Whether the agent proposes changes to the CV for the job. */
  readonly adjust: boolean;
  /** What the job's row in the list said the person lacks, if anything. */
  readonly gap: string | null;
  readonly goOn: boolean;
}

/** The mark of CV `cv` as it would go to an employer now, with the person's own file of it. */
const markOf = (cv: number) =>
  Effect.gen(function* () {
    const words = yield* cvMark(cv, []);
    const file = yield* originalOf(cv);
    return JSON.stringify([words, file?.goes === true ? file.digest : null]);
  });

/**
 * Runs `adding`, which makes an application, and keeps `yes` for what it made, or neither. A removed
 * CV that another application names is only marked, and takes no new yes.
 */
export const addedByYes = <E, R>(yes: JobYes, adding: Effect.Effect<number, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const added = Effect.gen(function* () {
      if (!(yield* listCvs).some(({ id }) => id === yes.cv))
        return yield* new CvNotFound({ id: yes.cv });
      const application = yield* adding;
      const row = {
        application_id: application,
        cv_id: yes.cv,
        cv_mark: yield* markOf(yes.cv),
        adjust: yes.adjust ? 1 : 0,
        gap: yes.gap,
        go_on: yes.goOn ? 1 : 0,
      };
      yield* sql`INSERT INTO chosen_jobs ${sql.insert(row)}`;
      return application;
    });
    return yield* sql.withTransaction(added);
  });

const Stored = Schema.Struct({
  cv: Schema.Int,
  mark: Schema.String,
  adjust: Schema.BooleanFromBit,
  gap: Schema.NullOr(Schema.String),
  goOn: Schema.BooleanFromBit,
  /** The run whose limit a wait was asked for last. */
  waitedFor: Schema.NullOr(Schema.Int),
});

/** The yes that started `application`, or nothing where it started another way. */
export const yesOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Stored,
      execute: (id) => sql`
        SELECT cv_id AS cv, cv_mark AS mark, adjust, gap, go_on AS goOn, waited_for AS waitedFor
        FROM chosen_jobs WHERE application_id = ${id}
      `,
    });
    return Option.getOrUndefined(yield* find(application));
  });

export type ChoiceAhead =
  | { readonly cv: number; readonly ahead: "adjust" | "asIs" }
  | { readonly again: CvAsksAgain };

const asks = (again: CvAsksAgain): ChoiceAhead => ({ again });

/**
 * The CV the person chose for `application` ahead, or why their yes covers it no more: the CV is
 * gone, it changed since, or the full posting demands `newGap`, which the list did not name.
 */
export const choiceAhead = (application: number, newGap?: string) =>
  Effect.gen(function* () {
    const yes = yield* yesOf(application);
    if (yes === undefined) return undefined;
    const { cv, mark, adjust } = yes;
    if (!(yield* listCvs).some(({ id }) => id === cv)) return asks({ why: "gone" });
    if ((yield* markOf(cv)) !== mark) return asks({ why: "changed" });
    if (newGap !== undefined) return asks({ why: "gap", gap: newGap });
    const chosen: ChoiceAhead = { cv, ahead: adjust ? "adjust" : "asIs" };
    return chosen;
  });

/** The applications whose yes covers the reset of a usage limit too. */
export const goingOn = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ application: number }>`
    SELECT application_id AS application FROM chosen_jobs WHERE go_on = 1 ORDER BY application_id
  `;
  return rows.map(({ application }) => application);
});

/**
 * The run of `application` that ended at a usage limit the person's yes covers, once for each run,
 * so a wait they call off stays off, also after a restart.
 */
export const takeGoOn = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const taking = Effect.gen(function* () {
      const yes = yield* yesOf(application);
      if (yes?.goOn !== true) return undefined;
      const runs = yield* runsOf(application);
      const run = runs.at(-1)?.id;
      if (run === undefined || run === yes.waitedFor || limitEnd(runs) === undefined)
        return undefined;
      yield* sql`UPDATE chosen_jobs SET waited_for = ${run} WHERE application_id = ${application}`;
      return run;
    });
    return yield* sql.withTransaction(taking);
  });

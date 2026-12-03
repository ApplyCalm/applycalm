// The person's own moves of an application, by Mark as applied or "Move to", and the record it
// keeps (PRD, Journey B step 9; DESIGN.md, The record of an application). Claude chose these while
// the owner was away (PROGRESS, Questions 16).
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationStatus, statusOf } from "./applications.ts";
import { recordedJob } from "./fit.ts";
import { givenAnswers, languageOf } from "./questions.ts";
import { changeApplication, confirmedHosts, runsOf } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/**
 * Moves `application` to `status`, as the person chose, and keeps the move for its record. A move
 * to Applied keeps the day too. A move to the status it has keeps nothing.
 */
export const moveApplication = (application: number, status: ApplicationStatus) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const moving = Effect.gen(function* () {
      if ((yield* statusOf(application)) === status) return;
      const move = { application_id: application, status, moved_at: at };
      yield* sql`INSERT INTO status_moves ${sql.insert(move)}`;
      yield* changeApplication(
        application,
        status === "applied" ? { status, applied_at: at } : { status },
      );
    });
    yield* sql.withTransaction(moving);
  });

const Move = Schema.Struct({ status: ApplicationStatus, at: Schema.String });

/** The moves the person made of `application`, the first first. */
const movesOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Move,
      execute: (key) => sql`
        SELECT status, moved_at AS at FROM status_moves WHERE application_id = ${key} ORDER BY id
      `,
    });
    return yield* findAll(application);
  });

/** The name of CV `id`. CVs are never removed, so it is always there. */
const cvName = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ name: Schema.String }),
      execute: (key) => sql`SELECT name FROM cvs WHERE id = ${key}`,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* Effect.die(new Error(`CV ${id} is gone.`));
    return found.value.name;
  });

/** The CV approved for `application`: the id and name of the CV it came from and its file. */
const sentCv = (application: number) =>
  Effect.gen(function* () {
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    const approved = events.findLastIndex((event) => event.kind === "tailorApproved");
    const approval = events[approved];
    const tailored = events.slice(0, approved).findLast((event) => event.kind === "tailor");
    if (approval?.kind !== "tailorApproved" || tailored?.kind !== "tailor") return null;
    return { id: tailored.cv, name: yield* cvName(tailored.cv), file: approval.file };
  });

/** The job's text as it was recorded, in paragraphs, or null before the agent recorded it. */
const jobText = (workspace: string, application: number) =>
  recordedJob(workspace, application).pipe(
    Effect.map(({ description }) => ({
      language: languageOf(description),
      text: description
        .split(/\n\s*\n/)
        .map((paragraph) => paragraph.trim())
        .filter((paragraph) => paragraph !== ""),
    })),
    Effect.catchTags({ JobNotRecorded: () => Effect.succeed(null) }),
  );

/**
 * What the record of `application` keeps beside its row of the list: the employer's site the
 * person confirmed, the CV sent, the answers given on question cards, the job's text from job.md
 * in `workspace`, and the person's moves. Each is left out when the application has none.
 */
export const keptRecord = (workspace: string, application: number) =>
  Effect.gen(function* () {
    yield* statusOf(application);
    return {
      site: (yield* confirmedHosts(application)).at(-1) ?? null,
      cv: yield* sentCv(application),
      answers: yield* givenAnswers(application),
      job: yield* jobText(workspace, application),
      moves: yield* movesOf(application),
    };
  });

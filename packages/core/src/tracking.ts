// The person's own moves of an application, by Mark as applied or "Move to", and the record it
// keeps (PRD, Journey B step 9; DESIGN.md, The record of an application). Claude chose these while
// the owner was away (PROGRESS, Questions 16).
import { writePrivateFile } from "./private-file.ts";
import { join } from "node:path";
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { activeTimeOf } from "./active-time.ts";
import {
  applicationFolder,
  ApplicationNotFound,
  ApplicationStatus,
  AT_WORK,
  keepMove,
  statusOf,
} from "./applications.ts";
import { attentionOf, leftByRun } from "./attention.ts";
import { filesHeld, heldCvFile } from "./approved-files.ts";
import { recordedJob } from "./fit.ts";
import { followMove, giveBack, reminderOf } from "./follow-ups.ts";
import { languageOf } from "./languages.ts";
import { noteNotApplication } from "./held-forms.ts";
import { leaveLine } from "./leave-line.ts";
import { SENT } from "./postings.ts";
import { answersIn, givenAnswers } from "./questions.ts";
import { wasSent } from "./sent-times.ts";
import { ownHost } from "./confirmed.ts";
import { changeApplication, confirmedHosts, runsOf, type StoredRun } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** Whether `application` shows another status than its own, by what its last run left. */
const showsAnother = (application: number, own: ApplicationStatus) =>
  Effect.gen(function* () {
    const waits = yield* attentionOf(application);
    if (waits === undefined || !leftByRun(waits)) return false;
    return own !== (waits.kind === "ready" ? "ready" : "needs_you");
  });

/**
 * Moves `application` to `status`, as the person chose, and keeps the move for its record. A move
 * to Applied keeps the day too, and starts its follow-up reminder on `followUpOn` when there is
 * one. A move back to work brings it back from Settled. A move to the status it has keeps
 * nothing, unless it shows another one, which the person then ends.
 */
export const moveApplication = (
  application: number,
  status: ApplicationStatus,
  followUpOn?: string,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const moving = Effect.gen(function* () {
      const from = yield* statusOf(application);
      if (from === status && !(yield* showsAnother(application, status))) return;
      // The person says so that no form they sent until now was the application.
      if (SENT.includes(from) && AT_WORK.includes(status)) yield* noteNotApplication(application);
      const correction =
        status === "applied" &&
        (SENT.includes(from) || from === "archived") &&
        (yield* wasSent(application));
      yield* keepMove(application, status, at);
      yield* changeApplication(
        application,
        status === "applied" && !correction ? { status, applied_at: at } : { status },
      );
      yield* followMove(application, status, followUpOn);
      if (AT_WORK.includes(status))
        yield* sql`UPDATE thread_state SET settled_at = NULL WHERE application_id = ${application}`;
      else yield* leaveLine(application);
    });
    yield* sql.withTransaction(moving);
  });

const Stood = Schema.Struct({ status: ApplicationStatus, updatedAt: Schema.String });

/** Where an application stood before it was archived, with its reminder, which an undo needs. */
export const placeOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Stood,
      execute: (id) => sql`
        SELECT status, updated_at AS updatedAt FROM applications WHERE id = ${id}
      `,
    });
    const found = yield* find(application);
    if (Option.isNone(found)) return yield* new ApplicationNotFound({ id: application });
    return { ...found.value, reminder: yield* reminderOf(application) };
  });
export type Place = Effect.Success<ReturnType<typeof placeOf>>;

/**
 * Puts `application` back at `place`, where it stood before the person archived it, and takes the
 * move out of its record. Answers false, and changes nothing, once it is archived no more.
 */
export const undoArchive = (application: number, place: Place) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const undoing = Effect.gen(function* () {
      if ((yield* statusOf(application)) !== "archived") return false;
      yield* sql`
        DELETE FROM status_moves WHERE id = (
          SELECT MAX(id) FROM status_moves WHERE application_id = ${application}
        )
      `;
      const back = { status: place.status, updated_at: place.updatedAt };
      yield* sql`UPDATE applications SET ${sql.update(back)} WHERE id = ${application}`;
      if (place.reminder !== undefined) yield* giveBack(place.reminder);
      return true;
    });
    return yield* sql.withTransaction(undoing);
  });

const Move = Schema.Struct({ status: ApplicationStatus, at: Schema.String });

/**
 * The moves of `application`, whose runs are `runs`, the first first: each the person made, and the
 * one to Applied it made by itself, with the site that said the application arrived (sent-forms.ts).
 */
const movesOf = (application: number, runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Move,
      execute: (key) => sql`
        SELECT status, moved_at AS at FROM status_moves WHERE application_id = ${key} ORDER BY id
      `,
    });
    const arrived = runs.flatMap((run) =>
      run.events.flatMap((event) => (event.kind === "applied" ? [event] : [])),
    );
    return (yield* findAll(application)).map((move) => {
      const site = arrived.find(({ at }) => move.status === "applied" && at === move.at)?.site;
      return site === undefined ? move : { ...move, site };
    });
  });

/** The name of CV `id`. A CV an application names keeps its row once removed (remove-cv.ts). */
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

/**
 * The CV approved in `runs`: the id and name of the CV it came from, and the file of it the form
 * holds, or the one approved until a form holds any.
 */
const sentIn = (runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    const events = runs.flatMap((run) => run.events);
    const approved = events.findLastIndex((event) => event.kind === "tailorApproved");
    const approval = events[approved];
    const tailored = events.slice(0, approved).findLast((event) => event.kind === "tailor");
    if (approval?.kind !== "tailorApproved" || tailored?.kind !== "tailor") return null;
    const file = heldCvFile(filesHeld(events.slice(approved)), approval.file) ?? approval.file;
    return { id: tailored.cv, name: yield* cvName(tailored.cv), file };
  });

/** The CV approved for `application`, as `sentIn` gives it. */
export const sentCv = (application: number) => Effect.flatMap(runsOf(application), sentIn);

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
 * in `workspace`, the person's moves and how long they were active in it. Each is left out when
 * the application has none. One transaction reads all but the job's text, so a form that arrives
 * meanwhile shows its move and its site together, or neither.
 */
export const keptRecord = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const reading = Effect.gen(function* () {
      yield* statusOf(application);
      const runs = yield* runsOf(application);
      return {
        site: ownHost(runs, yield* confirmedHosts(application)) ?? null,
        cv: yield* sentIn(runs),
        answers: answersIn(runs),
        moves: yield* movesOf(application, runs),
        activeMs: yield* activeTimeOf(application),
      };
    });
    const kept = yield* sql
      .withTransaction(reading)
      .pipe(Effect.provideService(SqlClient.BeginTransaction, "BEGIN"));
    return { ...kept, job: yield* jobText(workspace, application) };
  });

/** The text of answers.json for `answers`. */
export const answersText = (answers: Effect.Success<ReturnType<typeof givenAnswers>>) =>
  `${JSON.stringify(answers, null, 2)}\n`;

/**
 * Writes answers.json in the folder of `application` in `workspace` (ARCHITECTURE §6.1): each
 * answer the person gave on a question card so far, in the order asked. A card never takes a
 * sensitive value, which the agent hands to the person instead (§6.2).
 */
export const keepAnswersFile = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const dir = yield* applicationFolder(application);
    if (dir === null)
      return yield* Effect.die(new Error(`Application ${application} has no folder.`));
    const answers = yield* givenAnswers(application);
    const text = answersText(answers);
    return yield* Effect.promise(() =>
      writePrivateFile(join(workspace, dir, "answers.json"), text),
    );
  });

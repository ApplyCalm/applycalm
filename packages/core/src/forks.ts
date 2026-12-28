// A fork: a second application for the same job, to try another CV (T3_FEATURES row 42). It starts
// with the job, the CV and the answers of the one it came from, and no turn starts by itself.
import { join } from "node:path";
import { Clock, Data, Effect, Option, Scheduler, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { addApplication, AT_WORK, NewApplication, recordJob, storedRoute } from "./applications.ts";
import { dueByAnswers, recordedJob } from "./fit.ts";
import { copyAnswerFiles, type Made, takeBack, writeMade } from "./fork-files.ts";
import { familyOf, knownNow, type Member, noticeOf, siteWaits, siteWords } from "./fork-hold.ts";
import { forkFeed, siteCard } from "./fork-start.ts";
import { suggestedAt } from "./message-reads.ts";
import { countedRuns, cvStep } from "./page-waits.ts";
import { closedBeforeApplying } from "./postings.ts";
import { givenAnswers } from "./questions.ts";
import {
  append,
  changeStatus,
  confirmedHosts,
  leftUndone,
  runsOf,
  type StoredRun,
} from "./runs.ts";
import { renameApplication } from "./threads.ts";
import { answersText } from "./tracking.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** The application has no CV proposed or no way to apply yet, or its posting closed. */
export class NotForkable extends Data.TaggedError("NotForkable")<{ readonly id: number }> {}

/** Whether a row of `applications` can be forked: once a CV is proposed, while its posting is open. */
export const forkable = (sql: SqlClient.SqlClient) =>
  sql`(fit_summary_json IS NOT NULL AND route IS NOT NULL AND posting_state <> 'closed')`;

const Kin = Schema.Struct({
  id: Schema.Int,
  forkable: Schema.Int,
  /** The first application of its family, while another one is left in it. */
  family: Schema.NullOr(Schema.Int),
  cameFrom: Schema.NullOr(Schema.Int),
  /** Whether it began as a fork, also once the one it came from is deleted. */
  fork: Schema.Int,
  /** The name that tells it from the others of its family, once it has one. */
  name: Schema.NullOr(Schema.String),
});

/** Whether each application can be forked, and which others it belongs with. */
export const listKin = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Kin,
    execute: () => sql`
      SELECT id, ${forkable(sql)} AS forkable, f.came_from AS cameFrom,
        COALESCE(f.family <> f.application_id, 0) AS fork,
        CASE WHEN (SELECT count(*) FROM forks o WHERE o.family = f.family) > 1
          THEN f.family END AS family,
        CASE WHEN f.family IS NOT NULL THEN s.name END AS name
      FROM applications a LEFT JOIN forks f ON f.application_id = a.id
        LEFT JOIN thread_state s ON s.application_id = a.id
    `,
  });
  return new Map((yield* findAll(undefined)).map((kin) => [kin.id, kin]));
});

const Origin = Schema.Struct({
  company: NewApplication.fields.company,
  roleTitle: NewApplication.fields.roleTitle,
  location: NewApplication.fields.location,
  sourceUrl: NewApplication.fields.sourceUrl,
  route: Schema.NullOr(Schema.String),
  address: Schema.NullOr(Schema.String),
  name: Schema.NullOr(Schema.String),
});

const originOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Origin,
      execute: (key) => sql`
        SELECT company, role_title AS roleTitle, location, source_url AS sourceUrl,
          ${storedRoute(sql)} AS route, apply_url AS address, s.name
        FROM applications LEFT JOIN thread_state s ON s.application_id = id
        WHERE id = ${key} AND ${forkable(sql)}
      `,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new NotForkable({ id });
    return found.value;
  });

/** The site card a fork of application `id` would wait on, or null when it would ask about none. */
export const siteFor = (id: number) =>
  Effect.gen(function* () {
    const way = { ...(yield* originOf(id)), confirmed: yield* confirmedHosts(id) };
    const card = siteCard(yield* runsOf(id), way, yield* now).at(-1);
    return card?.kind === "site" ? card : null;
  });

/** Copies what the row of `from` and its own settings say of the job to `to`. */
const copyRow = (from: number, to: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      UPDATE applications SET (route, board_form, apply_url, ats_type, cv_id, fit_summary_json,
        posting_state, posting_checked_at, step_mode) = (
        SELECT route, board_form, apply_url, ats_type, cv_id, fit_summary_json,
          posting_state, posting_checked_at, step_mode FROM applications WHERE id = ${from}
      ) WHERE id = ${to}
    `;
    yield* sql`
      INSERT INTO agent_choices (application_id, account_id, model, effort, service_tier, opencode_model, pi_model, cli_model)
      SELECT ${to}, account_id, model, effort, service_tier, opencode_model, pi_model, cli_model
      FROM agent_choices WHERE application_id = ${from}
    `;
    yield* sql`
      INSERT INTO thread_state (application_id, search_id)
      SELECT ${to}, search_id FROM thread_state WHERE application_id = ${from}
    `;
  });

/** Has the tabs of `to` open where the person signed in for `from`. */
const copyProfile = (from: number, to: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO application_profiles (application_id, profile)
      SELECT ${to}, profile FROM application_profiles WHERE application_id = ${from}
    `;
  });

/** Puts `to` in the family of `from`, which starts one with its first fork. */
const joinFamily = (from: number, to: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // The agent never waits for the person to ask for the form of the first one. A sent one that
    // is deleted is news in each new fork.
    yield* sql`
      INSERT OR IGNORE INTO forks (application_id, family, form_asked) VALUES (${from}, ${from}, 1)
    `;
    yield* sql`
      INSERT INTO forks (application_id, family, came_from, sent_gone)
      SELECT ${to}, family, ${from}, sent_gone FROM forks WHERE application_id = ${from}
    `;
  });

/** The name of a fork, which tells it from the others: the job's or the person's, and a number. */
export function forkName(base: string, taken: readonly (string | null)[]): string {
  // A mention holds a name of at most 200 letters.
  const stem = base.replace(/ \(\d+\)$/u, "").slice(0, 190);
  let number = 2;
  while (taken.includes(`${stem} (${String(number)})`)) number += 1;
  return `${stem} (${String(number)})`;
}

/** Adds the run a fork starts with, which no agent ran, with the harness the last one had. */
const addFeed = (from: number, to: number, events: ReturnType<typeof forkFeed>["events"]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const [added] = yield* sql<{ id: number }>`
      INSERT INTO agent_runs (application_id, harness_id, state, events_json, started_at, ended_at)
      SELECT ${to}, harness_id, 'ended', '[]', ${at}, ${at} FROM agent_runs
      WHERE application_id = ${from} ORDER BY id DESC LIMIT 1
      RETURNING id
    `;
    if (added === undefined) return yield* new NotForkable({ id: from });
    return yield* append(added.id, events);
  });

/**
 * Makes a fork of application `id` in `workspace`, does `also` with it, and answers its number. It
 * asks about its site again, holds no messages, and is made all or none, with what `also` keeps. It
 * reads a file before its own transaction, so run it in no other: what else writes would then stand
 * still until that read is over (storage.ts).
 */
export const forkWith = <E>(
  workspace: string,
  id: number,
  also: (fork: number) => Effect.Effect<void, E, SqlClient.SqlClient>,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* originOf(id);
    // Read before the transaction, which waits for nothing.
    const job = yield* recordedJob(workspace, id);
    const made: Made = { files: [], folders: [] };
    const forking = Effect.gen(function* () {
      const { route, address, name, ...own } = yield* originOf(id);
      const suggested = (yield* suggestedAt(id)) !== undefined;
      const way = { route, address, suggested, confirmed: yield* confirmedHosts(id) };
      const { events, numbers } = forkFeed(yield* runsOf(id), way, yield* now);
      const fork = yield* addApplication({ ...own, status: "needs_you" });
      yield* copyRow(id, fork);
      yield* joinFamily(id, fork);
      yield* addFeed(id, fork, events);
      const taken = (yield* familyOf(fork)).map((member) => member.name);
      yield* renameApplication(fork, forkName(name ?? job.role, taken));
      const dir = join(workspace, yield* recordJob(workspace, fork, job));
      made.files.push(join(dir, "job.md"));
      made.folders.push(dir);
      yield* copyAnswerFiles(workspace, { from: id, to: fork }, numbers, made);
      const answers = Buffer.from(answersText(yield* givenAnswers(fork)));
      yield* Effect.sync(() => writeMade(made, join(dir, "answers.json"), answers));
      yield* also(fork);
      yield* copyProfile(id, fork);
      return fork;
    });
    return yield* sql.withTransaction(forking).pipe(
      Effect.onError(() => Effect.sync(() => takeBack(made))),
      Effect.uninterruptible,
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
  });

/** Makes a fork of application `id` in `workspace`, and answers its number. */
export const forkApplication = (workspace: string, id: number) =>
  forkWith(workspace, id, () => Effect.void);

/** What holds the application is not what its notice said, so the person reads it again first. */
export class HoldChanged extends Data.TaggedError("HoldChanged")<{ readonly id: number }> {}

/** Whether the person approved the CV in a run, or said yes to its site. */
const decided = ({ events }: StoredRun) =>
  events.some(({ kind }) => kind === "tailorApproved") ||
  siteWords(events).some((event) => event.kind === "siteAnswer" && event.confirmed);

/** Whether a turn began since the last such word of the person in `runs`. */
const turnedSince = (runs: readonly StoredRun[]) => {
  const last = runs.findLast(decided);
  return last === undefined || countedRuns(runs).at(-1) !== last || leftUndone(last);
};

/**
 * Puts `application`, whose `runs` these are, at work when the step after its approved CV is due and
 * never began, as nothing holds it any more. Answers whether it did, so that turn starts. One that
 * began and stopped has its own Try again or Hand back.
 */
export const startsNext = (application: number, runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    const waited = cvStep(runs) === "approved" && !siteWaits(runs) && !turnedSince(runs);
    const due = waited ? yield* dueByAnswers(application) : "none";
    // The look for the site, when due, is not what was held back.
    const starts = due !== "none" && due !== "job";
    if (starts) yield* changeStatus(application, "in_progress");
    return starts;
  });

/**
 * Keeps that the person goes on with `application` past what its notice, of key `key`, said: that
 * another was sent, or that the agent waits to be asked for the form. The form counts as asked for
 * only when the notice offered it, for which `busy` says whether the agent is at work. Answers
 * whether that starts the turn.
 */
export const goOnPast = (application: number, key: string, busy = false) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const going = Effect.gen(function* () {
      const family = yield* familyOf(application);
      const runs = yield* runsOf(application);
      const notice = noticeOf(family, application, runs, busy);
      if (notice?.key !== key) return yield* new HoldChanged({ id: application });
      yield* sql`
        UPDATE forks SET known_sent_json = ${knownNow(family, application)},
          form_asked = MAX(form_asked, ${notice.form ? 1 : 0})
        WHERE application_id = ${application}
      `;
      return yield* startsNext(application, runs);
    });
    return yield* sql.withTransaction(going);
  });

/**
 * Asks for another CV for the fork `application`: its CV card waits again, and the changes made for
 * the CV before stay in the feed alone. Only a fork has this, as it is there to try another CV.
 */
export const chooseAnother = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const asking = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      if (!(yield* canChooseAnother(yield* familyOf(application), application, runs)))
        return yield* new NotForkable({ id: application });
      const fit = runs.flatMap((run) => run.events).findLast((event) => event.kind === "fit");
      const last = runs.at(-1);
      if (fit?.kind !== "fit" || last === undefined)
        return yield* new NotForkable({ id: application });
      yield* append(last.id, [{ ...fit, at }]);
      return yield* changeStatus(application, "needs_you");
    });
    yield* sql.withTransaction(asking);
  });

/**
 * Whether `application` is a fork at work whose tailored CV waits, so its person may start from
 * another one.
 */
export const canChooseAnother = (
  family: readonly Member[],
  application: number,
  runs: readonly StoredRun[],
) =>
  Effect.gen(function* () {
    const own = family.find(({ id }) => id === application);
    if (own === undefined || own.family === application) return false;
    if (!AT_WORK.includes(own.status) || (yield* closedBeforeApplying(application))) return false;
    return cvStep(runs) === "changes" && !runs.some(({ state }) => state === "working");
  });

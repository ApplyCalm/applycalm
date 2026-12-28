// The employers a person follows, and the new jobs of each one's public job list (ROADMAP, Phase 5;
// ARCHITECTURE §6.4). The main process reads the lists. This keeps what they said and when each may
// be asked for again.
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { matchesWords } from "./job-words.ts";

export class EmployerNotFound extends Data.TaggedError("EmployerNotFound")<{
  readonly id: number;
}> {
  override get message(): string {
    return `Employer ${this.id} is not followed.`;
  }
}

/** The systems whose public job feed the app reads. Lever keeps European employers apart. */
export const JobSystem = Schema.Literals(["greenhouse", "lever", "lever-eu", "ashby"]);
export type JobSystem = typeof JobSystem.Type;

/** Why an employer's list could not be read the last time it was asked for. */
export const ListProblem = Schema.Literals([
  "gone",
  "refused",
  "noAnswer",
  "unreadable",
  "tooLong",
]);
export type ListProblem = typeof ListProblem.Type;

/** An employer's place on a system, the name the page shows and the words that limit its jobs. */
export interface Employer {
  readonly system: JobSystem;
  readonly board: string;
  readonly name: string;
  readonly words: string;
}

/** A job of a list: its id on the system, its title and its place, "" when the list names none. */
export interface FoundJob {
  readonly job: string;
  readonly title: string;
  readonly place: string;
  /** What the list says of the job beside those, where it says more. */
  readonly words?: string;
}

const HOUR = 60 * 60 * 1000;
/** A list is asked for about once a day, as the posting watch asks about a posting (§6.3). */
const DAY = 24 * HOUR;
const LONGEST = 7 * DAY;

const isoAt = (millis: number) => new Date(millis).toISOString();

/**
 * When a list that was missed `failed` times in a row may be asked for again. A miss that may be
 * this computer's own, as with no network, waits hours, and any other waits days. Both double.
 */
export const nextRead = (now: number, problem: ListProblem, failed: number): number =>
  now + Math.min((problem === "noAnswer" ? 3 * HOUR : DAY) * 2 ** Math.min(failed, 10), LONGEST);

const StoredEmployer = Schema.Struct({
  id: Schema.Int,
  system: JobSystem,
  board: Schema.String,
  name: Schema.String,
  words: Schema.String,
  dueAt: Schema.String,
  readAt: Schema.NullOr(Schema.String),
  failed: Schema.Int,
  problem: Schema.NullOr(ListProblem),
});
export type StoredEmployer = typeof StoredEmployer.Type;

/** Every employer the person follows, the one followed last first. */
const storedEmployers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: StoredEmployer,
    execute: () => sql`
      SELECT id, system, board, name, words, due_at AS dueAt, read_at AS readAt, failed, problem
      FROM followed_employers ORDER BY id DESC
    `,
  });
  return yield* list();
});

const NewJob = Schema.Struct({
  id: Schema.Int,
  employer: Schema.Int,
  title: Schema.String,
  place: Schema.String,
  foundAt: Schema.String,
});

/** The jobs that are new and still on their employer's list, the newest first. */
const newJobs = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: NewJob,
    execute: () => sql`
      SELECT id, employer_id AS employer, title, place, found_at AS foundAt FROM employer_jobs
      WHERE state = 'new' AND listed = 1 ORDER BY found_at DESC, id DESC
    `,
  });
  return yield* list();
});

const NewPosting = Schema.Struct({
  employer: Schema.Int,
  system: JobSystem,
  board: Schema.String,
  name: Schema.String,
  /** The words that limit the employer's jobs. */
  limit: Schema.String,
  job: Schema.String,
  title: Schema.String,
  place: Schema.String,
  words: Schema.String,
});
export type NewPosting = typeof NewPosting.Type;

/** The new jobs the person's words ask for, with whose each is and what its list says of it. */
export const newPostings = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: NewPosting,
    execute: () => sql`
      SELECT e.id AS employer, e.system, e.board, e.name, e.words AS "limit",
        j.job, j.title, j.place, j.words
      FROM employer_jobs j JOIN followed_employers e ON e.id = j.employer_id
      WHERE j.state = 'new' AND j.listed = 1 ORDER BY j.found_at DESC, j.id DESC
    `,
  });
  return (yield* list()).filter((posting) => matchesWords(posting, posting.limit));
});

/** Every employer with its new jobs the words ask for, and how many the words leave out. */
export const listEmployers = Effect.gen(function* () {
  const jobs = yield* newJobs;
  return (yield* storedEmployers).map((employer) => {
    const own = jobs.filter((job) => job.employer === employer.id);
    const asked = own.filter((job) => matchesWords(job, employer.words));
    return {
      ...employer,
      jobs: asked.map(({ id, title, place, foundAt }) => ({ id, title, place, foundAt })),
      left: own.length - asked.length,
    };
  });
});

/** The employers whose list may be asked for now, the one that waited longest first. */
export const employersDue = Effect.gen(function* () {
  const now = isoAt(yield* Clock.currentTimeMillis);
  return (yield* storedEmployers)
    .filter(({ dueAt }) => dueAt <= now)
    .toSorted((a, b) => (a.dueAt === b.dueAt ? a.id - b.id : a.dueAt < b.dueAt ? -1 : 1));
});

/**
 * Follows an employer and answers with its id. Its list may be asked for from `dueAt`, or at once.
 * An employer already followed keeps its place and its jobs, and takes the new words if there are any.
 */
export const followEmployer = ({ system, board, name, words }: Employer, dueAt?: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const due = isoAt(dueAt ?? (yield* Clock.currentTimeMillis));
    const follow = SqlSchema.findOne({
      Request: Schema.Void,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: () => sql`
        INSERT INTO followed_employers ${sql.insert({ system, board, name, words, due_at: due })}
        ON CONFLICT (system, board)
        DO UPDATE SET words = CASE excluded.words WHEN '' THEN words ELSE excluded.words END
        RETURNING id
      `,
    });
    return (yield* follow()).id;
  });

const followed = (id: number) =>
  Effect.map(storedEmployers, (all) => all.find((employer) => employer.id === id));

const ensureFollowed = (id: number) =>
  Effect.gen(function* () {
    if ((yield* followed(id)) === undefined) yield* new EmployerNotFound({ id });
  });

export const changeWords = (id: number, words: string) =>
  Effect.gen(function* () {
    yield* ensureFollowed(id);
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE followed_employers SET words = ${words} WHERE id = ${id}`;
  });

/** Stops following an employer, and deletes it with every job kept of it. */
export const stopFollowing = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const stopping = Effect.gen(function* () {
      yield* ensureFollowed(id);
      yield* sql`DELETE FROM employer_jobs WHERE employer_id = ${id}`;
      yield* sql`DELETE FROM followed_employers WHERE id = ${id}`;
    });
    yield* sql.withTransaction(stopping);
  });

/**
 * Counts the list of employer `id` as asked for now. The caller does this before the request goes
 * out, so an app that quits in the middle does not ask twice in a day.
 */
export const keepAsked = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const due = isoAt((yield* Clock.currentTimeMillis) + DAY);
    yield* sql`UPDATE followed_employers SET due_at = ${due} WHERE id = ${id}`;
  });

/**
 * Keeps the jobs the list of employer `id` holds now. Those of its first read were there before the
 * person followed it, so they are not new. A job that left the list is kept unlisted, so an old one
 * is not new when it returns. False means the person stopped following in the meantime.
 */
export const keepJobs = (id: number, jobs: readonly FoundJob[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      const employer = yield* followed(id);
      if (employer === undefined) return false;
      const now = yield* Clock.currentTimeMillis;
      const state = employer.readAt === null ? "known" : "new";
      yield* sql`UPDATE employer_jobs SET listed = 0 WHERE employer_id = ${id}`;
      for (const { job, title, place, words: said = "" } of jobs) {
        const words = state === "new" ? said : "";
        const row = { employer_id: id, job, title, place, words, found_at: isoAt(now), state };
        yield* sql`
          INSERT INTO employer_jobs ${sql.insert(row)}
          ON CONFLICT (employer_id, job)
          DO UPDATE SET title = excluded.title, place = excluded.place, listed = 1,
            words = CASE state WHEN 'new' THEN excluded.words ELSE '' END
        `;
      }
      const read = { read_at: isoAt(now), due_at: isoAt(now + DAY), failed: 0, problem: null };
      yield* sql`UPDATE followed_employers SET ${sql.update(read)} WHERE id = ${id}`;
      return true;
    });
    return yield* sql.withTransaction(keeping);
  });

/** Keeps why the list of employer `id` was missed, and puts the next request off for longer. */
export const keepProblem = (id: number, problem: ListProblem) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const employer = yield* followed(id);
    if (employer === undefined) return false;
    const failed = employer.failed + 1;
    const due = isoAt(nextRead(yield* Clock.currentTimeMillis, problem, failed));
    const missed = { problem, failed, due_at: due };
    yield* sql`UPDATE followed_employers SET ${sql.update(missed)} WHERE id = ${id}`;
    return true;
  });

export const dismissJob = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE employer_jobs SET state = 'dismissed' WHERE id = ${id} AND state = 'new'`;
  });

const TakenJob = Schema.Struct({
  system: JobSystem,
  board: Schema.String,
  job: Schema.String,
  title: Schema.String,
});

/**
 * Takes a new job off the list to start an application on it. A job already taken or dismissed, or
 * that its employer took down, gives undefined, so two presses start one application.
 */
export const takeJob = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: TakenJob,
      execute: (key) => sql`
        SELECT e.system, e.board, j.job, j.title
        FROM employer_jobs j JOIN followed_employers e ON e.id = j.employer_id
        WHERE j.id = ${key} AND j.state = 'new' AND j.listed = 1
      `,
    });
    const taking = Effect.gen(function* () {
      const found = Option.getOrUndefined(yield* find(id));
      if (found !== undefined)
        yield* sql`UPDATE employer_jobs SET state = 'started' WHERE id = ${id}`;
      return found;
    });
    return yield* sql.withTransaction(taking);
  });

/** Puts a job back whose application could not start. */
export const putJobBack = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE employer_jobs SET state = 'new' WHERE id = ${id} AND state = 'started'`;
  });

/** A job by its employer's place on a system and its id there. */
export interface JobAt extends Pick<Employer, "system" | "board"> {
  readonly job: string;
}

const jobIdAt = ({ system, board, job }: JobAt) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Void,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: () => sql`
        SELECT j.id FROM employer_jobs j JOIN followed_employers e ON e.id = j.employer_id
        WHERE e.system = ${system} AND e.board = ${board} AND j.job = ${job}
      `,
    });
    return Option.getOrUndefined(yield* find())?.id;
  });

/** Where job `id` is, or undefined once its employer is followed no more. */
export const jobPlace = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ system: JobSystem, board: Schema.String, job: Schema.String }),
      execute: (key) => sql`
        SELECT e.system, e.board, j.job
        FROM employer_jobs j JOIN followed_employers e ON e.id = j.employer_id WHERE j.id = ${key}
      `,
    });
    return Option.getOrUndefined(yield* find(id));
  });

/**
 * Notes that the person said no to the job at `at` in a list, took that back, or started it there.
 * Answers whether an employer they follow has it, as a job of any other is on no page of theirs.
 */
export const noteJob = (at: JobAt, what: "no" | "undone" | "started") =>
  Effect.gen(function* () {
    const id = yield* jobIdAt(at);
    if (id === undefined) return false;
    const [from, to] = {
      no: ["new", "dismissed"],
      undone: ["dismissed", "new"],
      started: ["new", "started"],
    }[what];
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE employer_jobs SET state = ${to} WHERE id = ${id} AND state = ${from}`;
    return true;
  });

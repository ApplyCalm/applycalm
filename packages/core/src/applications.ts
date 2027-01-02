// The person's applications, one for each job (ARCHITECTURE §6.2; PRD, Journey B).
import { mkdirSync, renameSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { removeFilesSync, writePrivateFileSync } from "./private-file.ts";
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationStatus } from "./application-status.ts";
import { canonicalCode, LanguageCode } from "./languages.ts";

export { ApplicationStatus } from "./application-status.ts";

/** The statuses of an application the agent works on, which the Workspace opens. */
export const AT_WORK: readonly ApplicationStatus[] = ["in_progress", "needs_you", "ready"];

/**
 * How the person applies: in a form the agent fills, on the employer's site or on a job board, by
 * hand on a job board only, or by email.
 */
export const ApplicationRoute = Schema.Literals([
  "employer_site",
  "board_form",
  "board_only",
  "email",
]);
export type ApplicationRoute = typeof ApplicationRoute.Type;

/** Whether the agent fills a form on `route`, on a site the person confirms first (PRD §6.2). */
export const fillsForm = (route: string | null): boolean =>
  route === "employer_site" || route === "board_form";

/**
 * The columns that keep `route` and the address it goes to. A board's form keeps the name
 * board_only, the only board route an older build knows, with a mark beside it (migration 19).
 */
export const routeColumns = (route: ApplicationRoute | null, url: string | null = null) => ({
  route: route === "board_form" ? "board_only" : route,
  board_form: route === "board_form" ? 1 : 0,
  apply_url: url,
});

/**
 * The route a row of `applications` holds, as `routeColumns` keeps it. A board's form always has an
 * address, so a mark with none was left by an older build, which wrote its own route over it.
 */
export const storedRoute = (sql: SqlClient.SqlClient) =>
  sql`
    CASE WHEN route = 'board_only' AND board_form = 1 AND apply_url IS NOT NULL
      THEN 'board_form' ELSE route END
  `;

/** A new application: the job as far as it is known, and where it starts. */
export const NewApplication = Schema.Struct({
  /** Empty until the agent reads the job. */
  company: Schema.NullOr(Schema.String),
  roleTitle: Schema.NullOr(Schema.String),
  location: Schema.NullOr(Schema.String),
  /** The link the person gave, if they gave one. */
  sourceUrl: Schema.NullOr(Schema.String),
  status: ApplicationStatus,
});
export type NewApplication = typeof NewApplication.Type;

/** What the Applications list shows of an application. */
export const StoredApplication = Schema.Struct({
  id: Schema.Int,
  ...NewApplication.fields,
  /** Empty until the agent finds the way to apply. */
  route: Schema.NullOr(ApplicationRoute),
  /** The language it goes out in, empty until the agent records the job. */
  language: Schema.NullOr(Schema.String),
  postingState: Schema.Literals(["open", "closed", "unchecked"]),
  postingClosedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  /** Set by every change to the application. */
  updatedAt: Schema.String,
});
export type StoredApplication = typeof StoredApplication.Type;

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** Keeps a new application, last changed now, and answers with its id, which none had before. */
export const addApplication = (application: NewApplication) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const add = SqlSchema.findOne({
      Request: NewApplication,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (row) => sql`
        INSERT INTO applications
          (id, company, role_title, location, source_url, status, created_at, updated_at)
        SELECT 1 + MAX(last_id, (SELECT COALESCE(MAX(id), 0) FROM applications)),
          ${row.company}, ${row.roleTitle}, ${row.location}, ${row.sourceUrl}, ${row.status},
          ${at}, ${at}
        FROM deleted_applications
        RETURNING id
      `,
    });
    return (yield* add(application)).id;
  });

/**
 * Keeps `link`, the page a search turn found, as the link of application `id`, which had none
 * (ARCHITECTURE §5). A link the application already has stays. Answers the link it has then, and
 * whether this call kept it.
 */
export const keepFoundLink = (id: number, link: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* statusOf(id);
    const columns = { source_url: link, updated_at: yield* now };
    const kept = yield* sql<{ id: number }>`
      UPDATE applications SET ${sql.update(columns)} WHERE id = ${id} AND source_url IS NULL
      RETURNING id
    `;
    if (kept.length > 0) return { link, fresh: true };
    const rows = yield* sql<{ link: string | null }>`
      SELECT source_url AS link FROM applications WHERE id = ${id}
    `;
    return { link: rows[0]?.link ?? link, fresh: false };
  });

/** A search has no job link until it finds one. A deleted application cannot start a turn. */
export const sourceUrlOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ sourceUrl: NewApplication.fields.sourceUrl }),
      execute: (key) => sql`SELECT source_url AS sourceUrl FROM applications WHERE id = ${key}`,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new ApplicationNotFound({ id });
    return found.value.sourceUrl;
  });

/** Every application, the one changed last first. */
export const listApplications = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: StoredApplication,
    execute: () => sql`
      SELECT id, company, role_title AS roleTitle, location, source_url AS sourceUrl, status,
        ${storedRoute(sql)} AS route, language,
        posting_state AS postingState, posting_closed_at AS postingClosedAt,
        created_at AS createdAt, updated_at AS updatedAt
      FROM applications
      ORDER BY updated_at DESC, id DESC
    `,
  });
  return yield* findAll(undefined);
});

/** The application that started from `link`, the one changed last of several, or none. */
export const applicationOf = (link: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number }>`
      SELECT id FROM applications WHERE source_url = ${link}
      ORDER BY updated_at DESC, id DESC LIMIT 1
    `;
    return rows[0]?.id;
  });

const line = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));
const atMost = <S extends Schema.Top>(item: S, max: number) =>
  Schema.Array(item).check(Schema.isMaxLength(max));

/**
 * The job as the agent read it (ac_job_record). The turn that reads it opens pages the person has
 * not confirmed, so it holds no profile and writes no fit, as the owner chose on 2026-12-08.
 */
export const JobRecord = Schema.Struct({
  company: line(200),
  role: line(200),
  /** The posting's text, as the agent read it. */
  description: line(100_000),
  /** The language the posting is written in, which the application goes out in (§12.5). */
  language: LanguageCode,
});
export type JobRecord = typeof JobRecord.Type;

/**
 * How the person's profile fits the job, each line in the person's language. The turn that
 * proposes the CV writes it (ac_resume_propose).
 */
export const JobFit = Schema.Struct({
  strengths: atMost(line(300), 12),
  gaps: atMost(line(300), 12),
});
export type JobFit = typeof JobFit.Type;

export class ApplicationNotFound extends Data.TaggedError("ApplicationNotFound")<{
  readonly id: number;
}> {}

/** A name's letters and digits in lower case, joined by hyphens, at most 40 of them. */
const slugOf = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-/, "")
    .slice(0, 40)
    .replace(/-$/, "");

/** The application's folder's name, by the day it was made and its job, as ARCHITECTURE §6.1 shows. */
const folderName = (createdAt: string, job: JobRecord) =>
  [createdAt.slice(0, 10), slugOf(job.company), slugOf(job.role)]
    .filter((part) => part !== "")
    .join("-");

const taken = (cause: unknown) =>
  cause instanceof Error && "code" in cause && cause.code === "EEXIST";

/** A path as every system can hold it, as one from Windows has its own separator until a restore. */
const slashed = (path: string) => path.replaceAll("\\", "/");

/**
 * Makes the application's own folder in the workspace, and gives its path in the workspace. Two
 * applications for one job on one day each keep one of their own, also when that of one `held` is
 * gone. The name with the number can be taken too, by a job whose title ends in it.
 */
function makeFolder(
  workspace: string,
  first: string,
  { id, held }: { readonly id: number; readonly held: ReadonlySet<string> },
): string {
  mkdirSync(join(workspace, "applications"), { recursive: true });
  for (let nth = 0; ; nth += 1) {
    const dir = [first, ...(nth > 0 ? [id] : []), ...(nth > 1 ? [nth] : [])].join("-");
    if (held.has(slashed(dir))) continue;
    try {
      mkdirSync(join(workspace, dir));
      return dir;
    } catch (cause) {
      if (!taken(cause)) throw cause;
    }
  }
}

/** job.md: the job as data first, so the file holds no words of the interface. */
const jobFile = ({ company, role, description }: JobRecord) =>
  `---\n${JSON.stringify({ company, role })}\n---\n\n${description}\n`;

const Kept = Schema.Struct({
  workspaceDir: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  chosen: Schema.NullOr(Schema.String),
});

/**
 * Keeps the job of application `id`, in place of any record before, and of a company and role
 * the person typed, as the owner chose on 2026-12-02: its company and role
 * in the table, and its description in job.md in the application's folder in `workspace`, made
 * at the first record. A fit kept before stays. Answers with that folder's path in the workspace.
 * The row and the files are written in one transaction that waits for nothing (record-job.ts).
 */
export const recordJob = (workspace: string, id: number, job: JobRecord) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.withTransaction(keepJob(sql, workspace, id, job));
  });

const keepJob = (sql: SqlClient.SqlClient, workspace: string, id: number, job: JobRecord) =>
  Effect.gen(function* () {
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Kept,
      execute: (key) => sql`
        SELECT workspace_dir AS workspaceDir, created_at AS createdAt,
          CASE WHEN fit_summary_json IS NOT NULL THEN language END AS chosen
        FROM applications WHERE id = ${key}
      `,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new ApplicationNotFound({ id });
    const { workspaceDir, createdAt, chosen } = found.value;
    // The files are written without a turn of the event loop, so the transaction holds the
    // store for none.
    const first = join("applications", folderName(createdAt, job));
    const others = yield* sql<{ readonly dir: string }>`
      SELECT replace(workspace_dir, char(92), '/') AS dir FROM applications
      WHERE instr(replace(workspace_dir, char(92), '/'), ${slashed(first)}) = 1
    `;
    const held = new Set(others.map((other) => other.dir));
    const dir =
      workspaceDir ?? (yield* Effect.sync(() => makeFolder(workspace, first, { id, held })));
    const file = join(workspace, dir, "job.md");
    const staged = `${file}.new`;
    const columns = {
      company: job.company,
      role_title: job.role,
      // Once a CV is proposed the person chooses the language, and a look for another site keeps it.
      language: chosen ?? canonicalCode(job.language),
      workspace_dir: dir,
      updated_at: yield* now,
    };
    // A folder this record made goes with a failure, so the next record takes its name.
    const undo = () => {
      removeFilesSync([staged]);
      if (workspaceDir === null) rmdirSync(join(workspace, dir));
    };
    // A file or a link left at the staged name goes, so the new file is made anew. It takes
    // job.md's place after the row changes, so a failure before then leaves both as they were.
    yield* Effect.sync(() => {
      removeFilesSync([staged]);
      writePrivateFileSync(staged, Buffer.from(jobFile(job)), "wx");
    }).pipe(
      Effect.andThen(sql`UPDATE applications SET ${sql.update(columns)} WHERE id = ${id}`),
      Effect.andThen(Effect.sync(() => renameSync(staged, file))),
      Effect.onError(() => Effect.sync(undo)),
    );
    return dir;
  });

/** The folder of application `id` in the workspace, or null before its job is recorded. */
export const applicationFolder = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ workspaceDir: Schema.NullOr(Schema.String) }),
      execute: (key) =>
        sql`SELECT workspace_dir AS workspaceDir FROM applications WHERE id = ${key}`,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new ApplicationNotFound({ id });
    return found.value.workspaceDir;
  });

/** The language application `id` goes out in, or null before its job is recorded. */
export const applicationLanguage = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ language: string | null }>`
      SELECT language FROM applications WHERE id = ${id}
    `;
    return rows[0]?.language ?? null;
  });

/** When application `id` was sent, or null while it never was. A correction keeps the day. */
export const appliedAtOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ appliedAt: Schema.NullOr(Schema.String) }),
      execute: (key) => sql`SELECT applied_at AS appliedAt FROM applications WHERE id = ${key}`,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new ApplicationNotFound({ id });
    return found.value.appliedAt;
  });

export const statusOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ status: ApplicationStatus }),
      execute: (key) => sql`SELECT status FROM applications WHERE id = ${key}`,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new ApplicationNotFound({ id });
    return found.value.status;
  });

/**
 * When application `id` last moved to Applied, by itself or by the person, also as a correction, or
 * null where the person took it back to work or to the Inbox since, whatever it moved to after.
 */
export const lastMovedToApplied = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ readonly status: string; readonly at: string }>`
      SELECT status, moved_at AS at FROM status_moves WHERE application_id = ${id}
        AND ${sql.in("status", ["inbox", ...AT_WORK, "applied"])} ORDER BY id DESC LIMIT 1
    `;
    return rows[0]?.status === "applied" ? rows[0].at : null;
  });

/** Keeps a status the person chose for `application` at `at`, which its record lists (tracking.ts). */
export const keepMove = (application: number, status: ApplicationStatus, at: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const move = { application_id: application, status, moved_at: at };
    yield* sql`INSERT INTO status_moves ${sql.insert(move)}`;
  });

const Chosen = Schema.Struct({ status: ApplicationStatus, at: Schema.String });

/** The last status `application` was moved to, and when, or undefined where it never was. */
export const lastMove = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Chosen,
      execute: (id) => sql`
        SELECT status, moved_at AS at FROM status_moves
        WHERE application_id = ${id} ORDER BY id DESC LIMIT 1
      `,
    });
    return Option.getOrUndefined(yield* find(application));
  });

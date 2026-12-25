// The posting watch's storage (ARCHITECTURE §6.3; PRD, Journey B step 10): which job postings are
// checked, and what an answer of the job's address changes. The main process sends the request.
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationNotFound, ApplicationStatus } from "./applications.ts";

/** What the job's address answered: closed, open, or anything else, which changes nothing. */
export type PostingAnswer = "open" | "closed" | "other";

/**
 * What an answer changed: the posting closed before the person applied, so the application
 * settles; it closed after, so only the day is kept; or nothing but the time of the check.
 */
export type PostingChange = "settled" | "closed" | "kept";

/** The statuses of an application the person sent, as the Applications list marks them. */
export const SENT: readonly ApplicationStatus[] = ["applied", "interview", "offer"];

/** An application whose posting is checked, and the job's address the request goes to. */
export const Posting = Schema.Struct({ application: Schema.Int, address: Schema.String });
export type Posting = typeof Posting.Type;

const PostingState = Schema.Literals(["open", "closed", "unchecked"]);

const DAY = 24 * 60 * 60 * 1000;

const isoAt = (millis: number) => new Date(millis).toISOString();

/** The postings due: of every application, or of `application` alone. */
const DueRequest = Schema.Struct({ since: Schema.String, application: Schema.NullOr(Schema.Int) });

/**
 * The postings the check asks about now: one never checked, or last checked `days` days ago or
 * more. A closed posting is never asked about again, nor one of an archived application or with
 * no job link.
 */
const dueNow = (application: number | null, days: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const since = isoAt((yield* Clock.currentTimeMillis) - days * DAY);
    const findAll = SqlSchema.findAll({
      Request: DueRequest,
      Result: Posting,
      execute: (due) => sql`
        SELECT id AS application, source_url AS address FROM applications
        WHERE posting_state <> 'closed' AND status <> 'archived' AND source_url IS NOT NULL
          AND (posting_checked_at IS NULL OR posting_checked_at <= ${due.since})
          AND (${due.application} IS NULL OR id = ${due.application})
        ORDER BY id
      `,
    });
    return yield* findAll({ since, application });
  });

/** Every posting due now, when each is checked every `days` days. */
export const postingsDue = (days: number) => dueNow(null, days);

/** The posting of `application` when it is due now, or undefined. */
export const postingDue = (application: number, days: number) =>
  Effect.map(dueNow(application, days), (due) => due[0]);

const Watched = Schema.Struct({
  status: ApplicationStatus,
  state: PostingState,
  address: Schema.NullOr(Schema.String),
});

/** The posting state, status and job link of `application`. */
const watched = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Watched,
      execute: (key) => sql`
        SELECT status, posting_state AS state, source_url AS address FROM applications
        WHERE id = ${key}
      `,
    });
    const found = yield* find(application);
    if (Option.isNone(found)) return yield* new ApplicationNotFound({ id: application });
    return found.value;
  });

/**
 * The posting of `application`, which is checked when the person opens it, or undefined when it
 * closed already, the application is archived or it has no job link.
 */
export const postingToCheck = (application: number) =>
  Effect.gen(function* () {
    const { status, state, address } = yield* watched(application);
    if (state === "closed" || status === "archived" || address === null) return undefined;
    return { application, address };
  });

/** Whether the posting of `application` closed before the person applied, which settled it. */
export const closedBeforeApplying = (application: number) =>
  Effect.map(
    watched(application),
    ({ status, state }) => state === "closed" && !SENT.includes(status),
  );

/**
 * Keeps what the job's address of `application` answered, and when. A closed answer keeps the day
 * the posting closed, and nothing opens it again, as T3 Code sweeps no settled thread.
 */
export const keepPostingAnswer = (application: number, answer: PostingAnswer) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      const { status, state } = yield* watched(application);
      const at = isoAt(yield* Clock.currentTimeMillis);
      const closing = answer === "closed" && state !== "closed";
      const columns = {
        posting_checked_at: at,
        ...(answer === "open" && state !== "closed" ? { posting_state: "open" } : {}),
        ...(closing ? { posting_state: "closed", posting_closed_at: at, updated_at: at } : {}),
      };
      yield* sql`UPDATE applications SET ${sql.update(columns)} WHERE id = ${application}`;
      const change: PostingChange = !closing
        ? "kept"
        : SENT.includes(status)
          ? "closed"
          : "settled";
      return change;
    });
    return yield* sql.withTransaction(keeping);
  });

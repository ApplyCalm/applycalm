// Prepared packs for job-board-only applications (PRD Journey C1) and email drafts for email
// routes (PRD Journey C2). Each writes a 0600 JSON file in the application's folder and appends
// its run event after Approve CV (ARCHITECTURE §3.6).
import { join } from "node:path";
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { applicationFolder } from "./applications.ts";
import { JobNotRecorded } from "./fit.ts";
import { writePrivateFile } from "./private-file.ts";
import { append, atWork, changeStatus, RunNotFound, runsOf } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

// Single RFC-5322-like address with no whitespace, control characters, query separators, or lists.
const EMAIL_PATTERN = /^[^\s@,;<>()[\]\\"'?&#]+@[^\s@,;<>()[\]\\"'?&#]+\.[^\s@,;<>()[\]\\"'?&#]+$/;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

const isValidEmail = (value: string): boolean =>
  EMAIL_PATTERN.test(value) && !hasControlChar(value);
const isSingleLine = (value: string): boolean => !hasControlChar(value);

const text = (min: number, max: number) =>
  Schema.String.check(Schema.isMinLength(min), Schema.isMaxLength(max));

/** One drafted answer in a job-board prepared pack. */
export const PackAnswer = Schema.Struct({
  question: text(1, 300),
  answer: text(1, 4000),
});
export type PackAnswer = typeof PackAnswer.Type;

/** Input to `ac_pack_prepare`: drafted answers and a short note for the person. */
export const PackInput = Schema.Struct({
  answers: Schema.Array(PackAnswer).check(Schema.isMaxLength(20)),
  note: text(0, 1000),
});
export type PackInput = typeof PackInput.Type;

/** Input to `ac_email_draft`: recipient email, single-line subject, and message body. */
export const EmailDraftInput = Schema.Struct({
  to: text(3, 320).check(
    Schema.isPattern(EMAIL_PATTERN),
    Schema.makeFilter((value) => !hasControlChar(value)),
  ),
  subject: text(1, 300).check(Schema.makeFilter(isSingleLine)),
  body: text(1, 8000),
});
export type EmailDraftInput = typeof EmailDraftInput.Type;

/** A prepared pack or email draft was requested for an application on a different route. */
export class WrongRoute extends Data.TaggedError("WrongRoute")<{
  readonly id: number;
  readonly expected: "board_only" | "email";
  readonly actual: string | null;
}> {}

/** The person has not approved the tailored CV yet, so no pack or email draft can reference it. */
export class CvNotApproved extends Data.TaggedError("CvNotApproved")<{ readonly id: number }> {}

/** An email draft failed strict recipient or subject checks before opening `mailto:`. */
export class InvalidEmailDraft extends Data.TaggedError("InvalidEmailDraft")<{
  readonly reason: string;
}> {}

const RunRoute = Schema.Struct({
  application: Schema.Int,
  route: Schema.NullOr(Schema.String),
});

const runApplicationRoute = (runId: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: RunRoute,
      execute: (key) => sql`
        SELECT a.id AS application, a.route AS route
        FROM agent_runs r JOIN applications a ON a.id = r.application_id WHERE r.id = ${key}
      `,
    });
    const found = yield* find(runId);
    if (Option.isNone(found)) return yield* new RunNotFound({ id: runId });
    return found.value;
  });

const approvedCvFile = (application: number) =>
  Effect.gen(function* () {
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    const approved = events.findLast((event) => event.kind === "tailorApproved");
    if (approved?.kind !== "tailorApproved") return yield* new CvNotApproved({ id: application });
    return approved.file;
  });

/**
 * Validates and prepares a job-board pack for run `runId`: verifies `board_only` route and an
 * approved CV, writes `pack.json` with mode 0600, appends the `pack` event, and marks the
 * application `ready_to_submit`.
 */
export const preparePack = (workspace: string, runId: number, input: PackInput) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    yield* atWork(runId);
    const { application, route } = yield* runApplicationRoute(runId);
    if (route !== "board_only")
      return yield* new WrongRoute({ id: application, expected: "board_only", actual: route });
    const file = yield* approvedCvFile(application);
    const dir = yield* applicationFolder(application);
    if (dir === null) return yield* new JobNotRecorded({ id: application });
    const payload = { file, answers: input.answers, note: input.note, at: happened };
    yield* Effect.promise(() =>
      writePrivateFile(join(workspace, dir, "pack.json"), `${JSON.stringify(payload, null, 2)}\n`),
    );
    yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* atWork(runId);
        yield* append(runId, [{ kind: "pack", ...payload }]);
        yield* changeStatus(application, "ready");
      }),
    );
    return { file, answers: input.answers, note: input.note };
  });

/**
 * Validates and saves an application email draft for run `runId`: verifies `email` route and an
 * approved CV, writes `email.json` with mode 0600, appends the `emailDraft` event, and marks the
 * application `ready_to_submit`.
 */
export const keepEmailDraft = (workspace: string, runId: number, input: EmailDraftInput) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    yield* atWork(runId);
    const { application, route } = yield* runApplicationRoute(runId);
    if (route !== "email")
      return yield* new WrongRoute({ id: application, expected: "email", actual: route });
    const file = yield* approvedCvFile(application);
    const dir = yield* applicationFolder(application);
    if (dir === null) return yield* new JobNotRecorded({ id: application });
    const payload = { ...input, file, at: happened };
    yield* Effect.promise(() =>
      writePrivateFile(join(workspace, dir, "email.json"), `${JSON.stringify(payload, null, 2)}\n`),
    );
    yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* atWork(runId);
        yield* append(runId, [{ kind: "emailDraft", ...payload }]);
        yield* changeStatus(application, "ready");
      }),
    );
    return { ...input, file };
  });

/** The latest drafted email for `application`, or undefined when none was saved. */
export const latestEmailDraft = (application: number) =>
  Effect.gen(function* () {
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    const found = events.findLast((event) => event.kind === "emailDraft");
    if (found?.kind !== "emailDraft") return undefined;
    return { to: found.to, subject: found.subject, body: found.body, file: found.file };
  });

/**
 * Builds a strictly validated `mailto:` URL from a saved email draft, refusing invalid recipients
 * or line breaks in the recipient/subject so header injection cannot occur.
 */
export function mailtoUrl(draft: EmailDraftInput): string {
  const to = draft.to.trim();
  if (!isValidEmail(to)) throw new InvalidEmailDraft({ reason: "invalid_recipient" });
  if (draft.subject.length === 0 || !isSingleLine(draft.subject))
    throw new InvalidEmailDraft({ reason: "invalid_subject" });
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`;
}

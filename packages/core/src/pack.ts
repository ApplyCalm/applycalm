// Prepared packs for job-board-only applications (PRD Journey C1) and email drafts for email
// routes (PRD Journey C2). Each verifies workspace containment, rejects symlinks, records one
// event in SQLite, and writes a 0600 JSON file in the application's folder (ARCHITECTURE §3.6).
import { lstat, realpath } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { applicationFolder } from "./applications.ts";
import { JobNotRecorded } from "./fit.ts";
import { writePrivateFile } from "./private-file.ts";
import { append, atWork, changeStatus, RunNotFound, runsOf } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

// Keeps mailto: URIs safely under OS URL caps (notably Windows ShellExecute ~2083 chars).
export const MAILTO_MAX_LENGTH = 2000;

const LOCAL_CHARS = /^[A-Za-z0-9.!#$'*+\-_]+$/;
const DOMAIN_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

/**
 * Linear-time printable-ASCII single email validator. Blocks whitespace, control characters,
 * bidi/invisible Unicode, query delimiters (`?&#`), `%`, `/`, `:`, `=`, and address lists.
 */
function isValidEmail(value: string): boolean {
  if (value.length < 3 || value.length > 320) return false;
  const parts = value.split("@");
  if (parts.length !== 2) return false;
  const [local = "", domain = ""] = parts;
  if (local.length === 0 || local.length > 64 || !LOCAL_CHARS.test(local)) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (domain.length < 3 || domain.length > 253) return false;
  const labels = domain.split(".");
  return labels.length >= 2 && labels.every((label) => DOMAIN_LABEL.test(label));
}

function hasForbiddenLineControl(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const c0OrDel = code < 0x20 || code === 0x7f;
    const c1OrSep = (code >= 0x80 && code <= 0x9f) || code === 0x2028 || code === 0x2029;
    if (c0OrDel || c1OrSep) return true;
  }
  return false;
}

const isSingleLine = (value: string): boolean => !hasForbiddenLineControl(value);
const hasNoNullByte = (value: string): boolean => !value.includes("\0");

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

/** Input to `ac_email_draft`: printable-ASCII recipient email, single-line subject, and body. */
export const EmailDraftInput = Schema.Struct({
  to: text(3, 320).check(Schema.makeFilter(isValidEmail)),
  subject: text(1, 300).check(Schema.makeFilter(isSingleLine)),
  body: text(1, 8000).check(Schema.makeFilter(hasNoNullByte)),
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

/** A prepared pack or email draft was already recorded for this application. */
export class AlreadyPrepared extends Data.TaggedError("AlreadyPrepared")<{
  readonly id: number;
  readonly kind: "pack" | "emailDraft";
}> {}

/** The target JSON file escaped the workspace or pointed at a symbolic link. */
export class UnsafePath extends Data.TaggedError("UnsafePath")<{ readonly path: string }> {}

/** An email draft failed strict recipient or subject checks before opening `mailto:`. */
export class InvalidEmailDraft extends Data.TaggedError("InvalidEmailDraft")<{
  readonly reason: string;
}> {}

const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/**
 * Verifies that `dir` resolves strictly inside `<workspace>/applications` and that `fileName`
 * inside it is not a symbolic link before writing.
 */
async function containedTargetPath(
  workspace: string,
  dir: string,
  fileName: "pack.json" | "email.json",
): Promise<string> {
  const appsRoot = await realpath(resolve(workspace, "applications"));
  const targetDir = await realpath(resolve(workspace, dir));
  const rel = relative(appsRoot, targetDir);
  if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || rel.startsWith("/"))
    throw new UnsafePath({ path: dir });
  const targetFile = join(targetDir, fileName);
  try {
    const info = await lstat(targetFile);
    if (info.isSymbolicLink() || !info.isFile()) throw new UnsafePath({ path: targetFile });
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  return targetFile;
}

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

const approvedCvFile = (application: number, kind: "pack" | "emailDraft") =>
  Effect.gen(function* () {
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    if (events.some((event) => event.kind === kind))
      return yield* new AlreadyPrepared({ id: application, kind });
    const approved = events.findLast((event) => event.kind === "tailorApproved");
    if (approved?.kind !== "tailorApproved") return yield* new CvNotApproved({ id: application });
    return approved.file;
  });

const resolveSafeTarget = (workspace: string, dir: string, fileName: "pack.json" | "email.json") =>
  Effect.tryPromise({
    try: () => containedTargetPath(workspace, dir, fileName),
    catch: (error) => (error instanceof UnsafePath ? error : new UnsafePath({ path: dir })),
  });

/**
 * Validates and prepares a job-board pack for run `runId`: verifies `board_only` route, an
 * approved CV, no prior pack, and a safe non-symlink target path; commits SQLite first, then
 * writes `pack.json` with mode 0600.
 */
export const preparePack = (workspace: string, runId: number, input: PackInput) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    yield* atWork(runId);
    const { application, route } = yield* runApplicationRoute(runId);
    if (route !== "board_only")
      return yield* new WrongRoute({ id: application, expected: "board_only", actual: route });
    const dir = yield* applicationFolder(application);
    if (dir === null) return yield* new JobNotRecorded({ id: application });
    const target = yield* resolveSafeTarget(workspace, dir, "pack.json");
    const file = yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* atWork(runId);
        const approved = yield* approvedCvFile(application, "pack");
        const payload = { file: approved, answers: input.answers, note: input.note, at: happened };
        yield* append(runId, [{ kind: "pack", ...payload }]);
        yield* changeStatus(application, "ready");
        return approved;
      }),
    );
    const payload = { file, answers: input.answers, note: input.note, at: happened };
    yield* Effect.promise(() => writePrivateFile(target, `${JSON.stringify(payload, null, 2)}\n`));
    return { file, answers: input.answers, note: input.note };
  });

/**
 * Validates and saves an application email draft for run `runId`: verifies `email` route, an
 * approved CV, no prior draft, and a safe non-symlink target path; commits SQLite first, then
 * writes `email.json` with mode 0600.
 */
export const keepEmailDraft = (workspace: string, runId: number, input: EmailDraftInput) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    yield* atWork(runId);
    const { application, route } = yield* runApplicationRoute(runId);
    if (route !== "email")
      return yield* new WrongRoute({ id: application, expected: "email", actual: route });
    const dir = yield* applicationFolder(application);
    if (dir === null) return yield* new JobNotRecorded({ id: application });
    const target = yield* resolveSafeTarget(workspace, dir, "email.json");
    const file = yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* atWork(runId);
        const approved = yield* approvedCvFile(application, "emailDraft");
        const payload = { ...input, file: approved, at: happened };
        yield* append(runId, [{ kind: "emailDraft", ...payload }]);
        yield* changeStatus(application, "ready");
        return approved;
      }),
    );
    const payload = { ...input, file, at: happened };
    yield* Effect.promise(() => writePrivateFile(target, `${JSON.stringify(payload, null, 2)}\n`));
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

/** Built `mailto:` URL and whether the body had to be omitted to stay under OS URL length limits. */
export interface MailtoLink {
  readonly url: string;
  readonly bodyOmitted: boolean;
}

/**
 * Builds a strictly validated RFC 6068 `mailto:` URL from a saved email draft (leaving `@`
 * unencoded). If the encoded URL exceeds `MAILTO_MAX_LENGTH`, omits the body so the mail app
 * still opens cleanly and the caller can copy the body to the clipboard.
 */
export function mailtoUrl(draft: EmailDraftInput): MailtoLink {
  const to = draft.to.trim();
  if (!isValidEmail(to)) throw new InvalidEmailDraft({ reason: "invalid_recipient" });
  if (draft.subject.length === 0 || !isSingleLine(draft.subject))
    throw new InvalidEmailDraft({ reason: "invalid_subject" });
  if (!hasNoNullByte(draft.body)) throw new InvalidEmailDraft({ reason: "invalid_body" });
  const base = `mailto:${to}?subject=${encodeURIComponent(draft.subject)}`;
  const full = `${base}&body=${encodeURIComponent(draft.body)}`;
  if (full.length <= MAILTO_MAX_LENGTH) return { url: full, bodyOmitted: false };
  return {
    url: base.length <= MAILTO_MAX_LENGTH ? base : `mailto:${to}`,
    bodyOmitted: true,
  };
}
